import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import { HttpError } from '../http/router.ts';
import type { Route } from '../http/router.ts';

/** How long a requested export stays downloadable; the replay provider's receipts use the same 7 days. */
export const EXPORT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
/** What every export holds (`exportPlayerData`: data.json plus the player's kept images). */
export const EXPORT_FORMATS = ['json', 'images'] as const;

/** The app's `DataExportReceipt` (`apps/mobile/src/privacy/data.ts`): what `exportData` reads. */
export type DataExportReceipt = { exportId: string; expiresAt: string; formats: readonly (typeof EXPORT_FORMATS)[number][] };
export type ExportRequest = { exportId: string; playerId: string; requestedAt: number; expiresAt: number };

/** Port. Records the request and its `privacy.export_requested` outbox event together; false for an unknown player. */
export interface ExportRequestStore { record(req: ExportRequest): Promise<boolean> }

export type ExportRequestRouteDeps = { store: ExportRequestStore; sessions: SessionSigner; newId: () => string; now: () => number };

/** Pure. The request a player makes at `at`, and the receipt the app shows for it. */
export function exportRequest(playerId: string, exportId: string, at: number): ExportRequest {
  return { exportId, playerId, requestedAt: at, expiresAt: at + EXPORT_RETENTION_MS };
}
export const toReceipt = (r: ExportRequest): DataExportReceipt =>
  ({ exportId: r.exportId, expiresAt: new Date(r.expiresAt).toISOString(), formats: EXPORT_FORMATS });

/**
 * `POST /v1/privacy/export` (Idempotency-Key required): records the caller's export request and answers 202 with
 * its receipt. The router replays the first receipt for a retried key, so one tap is one export; a new key is a new
 * export. Building the zip (`exportPlayerData`) runs off the outbox event, never inside this request.
 */
export function exportRequestRoutes(deps: ExportRequestRouteDeps): Route[] {
  return [{
    method: 'POST',
    path: '/v1/privacy/export',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const req = exportRequest(bearerPlayer(deps.sessions, ctx.headers), deps.newId(), deps.now());
      if (!(await deps.store.record(req))) throw new HttpError(404, 'not_found');
      return { status: 202, body: toReceipt(req) };
    },
  }];
}
