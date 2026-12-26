import type { Db, Isolation, Row } from '../db/ports.ts';
import type { DeletionRequest, DeletionStore, ScheduleResult } from './deletion.ts';

/** Scheduling joins a keyed route's transaction; the hard-delete job keeps DELETION_ISOLATION. */
export const SCHEDULE_ISOLATION: Isolation = 'READ COMMITTED';

/** The schedule half of DeletionStore; the hard-delete job's Postgres side is a later slice of #517. */
export type DeletionScheduler = Pick<DeletionStore, 'scheduleDeletion'>;

const COLS = 'player_id, idempotency_key, status, requested_at, hard_delete_at, completed_at';
const iso = (v: unknown): string => (v as Date).toISOString();
const fromRow = (r: Row): DeletionRequest => ({
  playerId: String(r.player_id), idempotencyKey: String(r.idempotency_key), status: r.status as DeletionRequest['status'],
  requestedAt: iso(r.requested_at), hardDeleteAt: iso(r.hard_delete_at), completedAt: r.completed_at == null ? null : iso(r.completed_at),
});

/**
 * Postgres scheduler on `account_deletions` (`db/account-deletion.sql`), with the memory store's answers. It runs at
 * READ COMMITTED so it can join `POST /v1/privacy/delete`'s keyed transaction (`inIdempotentTx` refuses SERIALIZABLE
 * there): the player's row is locked FOR UPDATE, and the primary key (one request per player) and UNIQUE
 * idempotency_key decide every race. The insert takes no conflict target, so a racing winner on either constraint
 * makes it a no-op, and the re-read after it sees that winner's committed row. The request and its
 * `account.deletion_requested` outbox row commit together or not at all.
 */
export function createPgDeletionScheduler(db: Db): DeletionScheduler {
  return {
    scheduleDeletion: ({ playerId, idempotencyKey, requestedAt, hardDeleteAt }) => db.tx(async (tx) => {
      const byKey = async (): Promise<ScheduleResult | undefined> => {
        const prior = (await tx.query(`SELECT ${COLS} FROM account_deletions WHERE idempotency_key = $1`, [idempotencyKey])).rows[0];
        if (prior) return prior.player_id === playerId ? { ok: true, request: fromRow(prior) } : { ok: false, error: 'idempotency_conflict' };
        return undefined;
      };
      await tx.query('SELECT 1 FROM players WHERE id = $1 FOR UPDATE', [playerId]);
      const prior = await byKey();
      if (prior) return prior;
      const r = await tx.query(
        `INSERT INTO account_deletions (player_id, idempotency_key, status, requested_at, hard_delete_at)
         VALUES ($1, $2, 'pending', $3, $4) ON CONFLICT DO NOTHING RETURNING ${COLS}`,
        [playerId, idempotencyKey, new Date(requestedAt), new Date(hardDeleteAt)]);
      const row = r.rows[0];
      if (!row) return (await byKey()) ?? { ok: false, error: 'already_scheduled' };
      const request = fromRow(row);
      await tx.query('INSERT INTO outbox (topic, payload, created_at) VALUES ($1, $2, $3)',
        ['account.deletion_requested', JSON.stringify({ playerId, hardDeleteAt: request.hardDeleteAt }), new Date(requestedAt)]);
      return { ok: true, request };
    }, { isolation: SCHEDULE_ISOLATION }),
  };
}
