import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';

export const EXPORT_SCHEMA_VERSION = '1.0';
export const DATA_INVENTORY_SECTIONS = ['account', 'households', 'quests', 'proofs', 'progression', 'subscriptions'] as const;
export const EXCLUDED_STORES = ['cache', 'vision-ai', 'realtime-ai', 'voice-ai', 'telemetry'] as const;

export type InventorySection = (typeof DATA_INVENTORY_SECTIONS)[number];
export type MediaKind = 'proof_frame' | 'ledger_panel' | 'ledger_audio';
export type PlayerRecords = { account: Record<string, unknown>; households: Record<string, unknown>[]; quests: Record<string, unknown>[]; proofs: Record<string, unknown>[]; progression: Record<string, unknown>; subscriptions: Record<string, unknown>[] };
export type MediaAsset = { id: string; ownerId: string; kind: MediaKind; filename: string; contentType: string; bytes: Uint8Array };

/** Port. SQL store reads all owned tables in one REPEATABLE READ snapshot transaction. */
export interface PlayerDataReader { read(playerId: string): Promise<PlayerRecords | null>; }
/** Port. Object-store reader returning player-kept redacted proof frames and Ledger media. */
export interface PlayerMediaReader { listOwned(playerId: string): Promise<MediaAsset[]>; }

export type ExportDeps = { data: PlayerDataReader; media: PlayerMediaReader; now: () => Date };
export type ExportFileEntry = { path: string; contentType: string; bytes: number; sha256: string };
export type ExportManifest = { schemaVersion: string; exportedAt: string; playerId: string; sections: readonly InventorySection[]; excludedStores: readonly string[]; files: ExportFileEntry[] };
export type ExportResult =
  | { ok: true; filename: string; contentType: 'application/zip'; bytes: Uint8Array; manifest: ExportManifest }
  | { ok: false; reason: 'not_found' | 'invalid_player_id' };

const SECRET_KEY = /^(password|secret|token|private_?key|access_?token|refresh_?token|session_?token|api_?key)$/i;

function stripSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (!SECRET_KEY.test(k)) out[k] = stripSecrets(v);
    return out;
  }
  return value;
}

function safeSegment(raw: string, fallback: string): string {
  const base = raw.split(/[\\/]/).pop() ?? '';
  return base.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '') || fallback;
}

function buildZip(entries: { path: string; bytes: Uint8Array }[]): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.path, 'utf8');
    const data = Buffer.from(e.bytes.buffer, e.bytes.byteOffset, e.bytes.byteLength);
    const sum = crc32(data) >>> 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt32LE(sum, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt32LE(sum, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, data);
    centrals.push(ch, name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = centrals.reduce((n, b) => n + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12); eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, ...centrals, eocd]));
}

export async function exportPlayerData(deps: ExportDeps, playerId: string): Promise<ExportResult> {
  const id = playerId.trim();
  if (!id) return { ok: false, reason: 'invalid_player_id' };
  const records = await deps.data.read(id);
  if (!records) return { ok: false, reason: 'not_found' };

  const exportedAt = deps.now().toISOString();
  const dataBytes = Buffer.from(JSON.stringify(stripSecrets({
    schemaVersion: EXPORT_SCHEMA_VERSION, exportedAt, playerId: id, ...records,
  }), null, 2), 'utf8');
  const owned = (await deps.media.listOwned(id)).filter((m) => m.ownerId === id);

  const zipFiles = [
    { path: 'data.json', contentType: 'application/json', bytes: dataBytes as Uint8Array },
    ...owned.map((m) => ({
      path: `images/${m.kind}/${safeSegment(m.id, 'item')}-${safeSegment(m.filename, 'media.bin')}`,
      contentType: m.contentType,
      bytes: m.bytes,
    })),
  ];

  const manifest: ExportManifest = {
    schemaVersion: EXPORT_SCHEMA_VERSION, exportedAt, playerId: id,
    sections: DATA_INVENTORY_SECTIONS, excludedStores: EXCLUDED_STORES,
    files: zipFiles.map((f) => ({ path: f.path, contentType: f.contentType, bytes: f.bytes.byteLength, sha256: createHash('sha256').update(f.bytes).digest('hex') })),
  };
  const bytes = buildZip([{ path: 'manifest.json', bytes: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') }, ...zipFiles]);
  return { ok: true, filename: `rift-export-${safeSegment(id, 'player')}-${exportedAt.slice(0, 10)}.zip`, contentType: 'application/zip', bytes, manifest };
}
