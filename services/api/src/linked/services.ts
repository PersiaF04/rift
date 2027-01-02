import type { Db } from '../db/ports.ts';

/** The app's `LinkedService` (`apps/mobile/src/api/types.ts`). */
export type LinkedServiceStatus = 'disconnected' | 'connecting' | 'connected' | 'auth_failed' | 'revoked';
export type LinkedService = { id: string; name: string; status: LinkedServiceStatus; handle?: string; note?: string };

/**
 * The services RIFT offers, in the order the Linked services screen lists them. The ids are the app's `ServiceId`
 * (`apps/mobile/src/services/linkedServices.ts`); `reading` is the CSV shelf import that proofs record as `csv_import`.
 */
export const LINKED_SERVICES = [
  { id: 'github', name: 'GitHub' },
  { id: 'reading', name: 'Reading import' },
] as const;

/** A stored link: every status but `disconnected`, which is the absence of a row. */
export type LinkRow = { serviceId: string; status: Exclude<LinkedServiceStatus, 'disconnected'>; handle: string | null; note: string | null };

/** Every offered service, in catalogue order, with the player's row where there is one. Rows for unknown ids are dropped. */
export function listLinkedServices(rows: readonly LinkRow[]): LinkedService[] {
  const byId = new Map(rows.map((r) => [r.serviceId, r]));
  return LINKED_SERVICES.map(({ id, name }) => {
    const row = byId.get(id);
    if (!row) return { id, name, status: 'disconnected' };
    return { id, name, status: row.status, ...(row.handle ? { handle: row.handle } : {}), ...(row.note ? { note: row.note } : {}) };
  });
}

/** Pure. The service RIFT offers under `id` as the app shows it once unlinked, or undefined for an id it doesn't offer. */
export function disconnectedService(id: string): LinkedService | undefined {
  const s = LINKED_SERVICES.find((x) => x.id === id);
  return s && { id: s.id, name: s.name, status: 'disconnected' };
}

export interface LinkedServiceStore {
  /** The player's linked services, every offered one included. */
  list(playerId: string): Promise<LinkedService[]>;
  /** Removes the player's row for an offered service; no row is already disconnected, so it is not an error. */
  disconnect(playerId: string, serviceId: string): Promise<void>;
}

/**
 * Postgres store on `linked_services`. The list is one read by primary key prefix and disconnect one DELETE by primary
 * key, so READ COMMITTED is enough: a racing connect and disconnect each run as one statement on the row's key, and
 * the keyed route's idempotency row decides a retried disconnect.
 */
export function createPgLinkedServices(db: Db): LinkedServiceStore {
  return {
    async list(playerId) {
      const r = await db.query<{ service_id: string; status: LinkRow['status']; handle: string | null; note: string | null }>(
        'SELECT service_id, status, handle, note FROM linked_services WHERE player_id = $1', [playerId]);
      return listLinkedServices(r.rows.map((x) => ({ serviceId: x.service_id, status: x.status, handle: x.handle, note: x.note })));
    },
    async disconnect(playerId, serviceId) {
      await db.query('DELETE FROM linked_services WHERE player_id = $1 AND service_id = $2', [playerId, serviceId]);
    },
  };
}
