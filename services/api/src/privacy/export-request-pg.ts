import type { Db } from '../db/ports.ts';
import type { ExportRequestStore } from './export-request.ts';

/**
 * Postgres store on `data_exports` (`db/data-exports.sql`). It runs at READ COMMITTED so it joins the keyed route's
 * transaction, where the idempotency row's unique key decides a retry race. Each request has a fresh id, so two
 * requests never race on one row. The insert reads the player in the same statement, so an unknown player writes
 * nothing; the request and its `privacy.export_requested` outbox row commit together or not at all.
 */
export function createPgExportRequests(db: Db): ExportRequestStore {
  return {
    record: ({ exportId, playerId, requestedAt, expiresAt }) => db.tx(async (tx) => {
      const r = await tx.query(
        `INSERT INTO data_exports (id, player_id, status, requested_at, expires_at)
         SELECT $1, id, 'pending', $3, $4 FROM players WHERE id = $2 RETURNING id`,
        [exportId, playerId, new Date(requestedAt), new Date(expiresAt)]);
      if (!r.rows[0]) return false;
      await tx.query('INSERT INTO outbox (topic, payload, created_at) VALUES ($1, $2, $3)',
        ['privacy.export_requested', JSON.stringify({ exportId, playerId }), new Date(requestedAt)]);
      return true;
    }, { isolation: 'READ COMMITTED' }),
  };
}
