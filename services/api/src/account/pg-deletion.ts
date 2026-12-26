import type { Db, Row } from '../db/ports.ts';
import { DELETION_ISOLATION } from './deletion.ts';
import type { DeletionRequest, DeletionStore } from './deletion.ts';

/** The schedule half of DeletionStore; the hard-delete job's Postgres side is a later slice of #517. */
export type DeletionScheduler = Pick<DeletionStore, 'scheduleDeletion'>;

const COLS = 'player_id, idempotency_key, status, requested_at, hard_delete_at, completed_at';
const iso = (v: unknown): string => (v as Date).toISOString();
const fromRow = (r: Row): DeletionRequest => ({
  playerId: String(r.player_id), idempotencyKey: String(r.idempotency_key), status: r.status as DeletionRequest['status'],
  requestedAt: iso(r.requested_at), hardDeleteAt: iso(r.hard_delete_at), completedAt: r.completed_at == null ? null : iso(r.completed_at),
});

/**
 * Postgres scheduler on `account_deletions` (`db/account-deletion.sql`), with the memory store's answers. One
 * SERIALIZABLE transaction (DELETION_ISOLATION) reads the client's key, inserts the request and appends its
 * `account.deletion_requested` outbox row, so the event commits with the request or not at all. The primary key
 * (one request per player) and UNIQUE idempotency_key back up the read; a lost SSI race is retried by `db.tx`
 * and then answers from the winner's row.
 */
export function createPgDeletionScheduler(db: Db): DeletionScheduler {
  return {
    scheduleDeletion: ({ playerId, idempotencyKey, requestedAt, hardDeleteAt }) => db.tx(async (tx) => {
      const prior = (await tx.query(`SELECT ${COLS} FROM account_deletions WHERE idempotency_key = $1`, [idempotencyKey])).rows[0];
      if (prior) return prior.player_id === playerId ? { ok: true, request: fromRow(prior) } : { ok: false, error: 'idempotency_conflict' };
      const r = await tx.query(
        `INSERT INTO account_deletions (player_id, idempotency_key, status, requested_at, hard_delete_at)
         VALUES ($1, $2, 'pending', $3, $4) ON CONFLICT (player_id) DO NOTHING RETURNING ${COLS}`,
        [playerId, idempotencyKey, new Date(requestedAt), new Date(hardDeleteAt)]);
      const row = r.rows[0];
      if (!row) return { ok: false, error: 'already_scheduled' };
      const request = fromRow(row);
      await tx.query('INSERT INTO outbox (topic, payload, created_at) VALUES ($1, $2, $3)',
        ['account.deletion_requested', JSON.stringify({ playerId, hardDeleteAt: request.hardDeleteAt }), new Date(requestedAt)]);
      return { ok: true, request };
    }, { isolation: DELETION_ISOLATION }),
  };
}
