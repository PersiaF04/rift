import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createZip } from './zip.ts';
import type { ZipEntry } from './zip.ts';

export type ExportMediaKind = 'proof_frame' | 'ledger_panel' | 'ledger_audio';
export type ExportAccount = {
  id: string; handle: string; authSubject: string; passkeyPublicKeyIds: string[];
  ageGateVersion: string; termsVersion: string; timezone: string; createdAt: string;
};
/** Player-owned Postgres domains per docs/data-inventory.md. */
export type ExportDbSnapshot = {
  account: ExportAccount;
  households: Record<string, unknown>[];
  quests: Record<string, unknown>[];
  proofs: Record<string, unknown>[];
  progression: Record<string, unknown>[];
  subscriptions: Record<string, unknown>[];
};
export type ExportMediaItem = {
  id: string; playerId: string; kind: ExportMediaKind;
  contentType: string; createdAt: string; bytes: Uint8Array;
};
export interface ExportDataPort { loadPlayerData(playerId: string): Promise<ExportDbSnapshot | null>; }
export interface ExportMediaPort { listPlayerMedia(playerId: string): Promise<ExportMediaItem[]>; }
export type ExportDeps = { data: ExportDataPort; media: ExportMediaPort; clock: () => Date };

export const EXPORT_INVENTORY = {
  included: ['db', 'media-store', 'payments'] as const,
  excluded: ['cache', 'mobile', 'vision-ai', 'realtime-ai', 'voice-ai', 'identity', 'telemetry'] as const,
};
export type ExportFileEntry = { path: string; contentType: string; bytes: number; sha256: string; createdAt?: string };
export type ExportManifest = {
  schemaVersion: 1; exportedAt: string; playerId: string;
  inventory: typeof EXPORT_INVENTORY; files: ExportFileEntry[];
};
export type ExportArchive = {
  filename: string; contentType: 'application/zip'; archive: Buffer; manifest: ExportManifest;
};

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg',
};
const safeToken = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_');
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

export async function exportPlayerData(deps: ExportDeps, playerId: string): Promise<ExportArchive | null> {
  if (!playerId) throw new Error('playerId required');
  const snapshot = await deps.data.loadPlayerData(playerId);
  if (!snapshot) return null;
  if (snapshot.account.id !== playerId) throw new Error('export account ownership mismatch');

  const media = await deps.media.listPlayerMedia(playerId);
  const exportedAt = deps.clock().toISOString();
  const dataBytes = Buffer.from(JSON.stringify({ schemaVersion: 1, exportedAt, playerId, ...snapshot }, null, 2));
  const entries: ZipEntry[] = [{ name: 'data.json', data: dataBytes }];
  const files: ExportFileEntry[] = [
    { path: 'data.json', contentType: 'application/json', bytes: dataBytes.length, sha256: sha256(dataBytes) },
  ];

  for (const item of media) {
    if (item.playerId !== playerId) throw new Error('export media ownership mismatch');
    const path = `media/${item.kind}/${safeToken(item.id)}.${EXT[item.contentType] ?? 'bin'}`;
    entries.push({ name: path, data: item.bytes });
    files.push({
      path, contentType: item.contentType, bytes: item.bytes.byteLength, sha256: sha256(item.bytes), createdAt: item.createdAt,
    });
  }

  const manifest: ExportManifest = { schemaVersion: 1, exportedAt, playerId, inventory: EXPORT_INVENTORY, files };
  const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2));
  const archive = createZip([{ name: 'manifest.json', data: manifestBytes }, ...entries]);
  const filename = `rift-export-${safeToken(playerId)}-${exportedAt.slice(0, 10)}.zip`;
  return { filename, contentType: 'application/zip', archive, manifest };
}

export function createExportHandler(
  deps: ExportDeps,
  authenticate: (req: IncomingMessage) => Promise<string | null>,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const json = (res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...extra });
    res.end(JSON.stringify(body));
  };
  return async (req, res) => {
    try {
      if (req.method !== 'GET') return json(res, 405, { error: 'method not allowed' }, { allow: 'GET' });
      const playerId = await authenticate(req);
      if (!playerId) return json(res, 401, { error: 'unauthorized' });
      const result = await exportPlayerData(deps, playerId);
      if (!result) return json(res, 404, { error: 'not found' });
      res.writeHead(200, {
        'content-type': result.contentType,
        'content-disposition': `attachment; filename="${result.filename}"`,
        'content-length': String(result.archive.length),
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(result.archive);
    } catch {
      if (!res.headersSent) json(res, 500, { error: 'internal error' });
    }
  };
}
