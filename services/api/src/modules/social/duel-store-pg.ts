import type { Db, Queryable, Row } from '../../db/ports.ts';
import { DUEL_ACCEPT_WINDOW_MS } from './duel-lifecycle.ts';
import type { DuelResult, DuelStore, DuelTx, WeeklyDuel } from './duels.ts';

/** A second pending or active duel for the same pair in the same ISO week (`weekly_duels_open_pair_week_idx`). */
export class DuelPairTakenError extends Error { constructor() { super('duel_pair_taken'); } }

const ms = (col: string) => `round(extract(epoch from ${col}) * 1000)::float8`;
const DUEL_COLS = `id, week_key, challenger_id, opponent_id, ${ms('ends_at')} AS ends_ms, status, idempotency_key,
  ${ms('created_at')} AS created_ms, ${ms('accepted_at')} AS accepted_ms, ${ms('ended_at')} AS ended_ms, winner_id`;
// ISO week ids (`2026-W51`) start on Monday 00:00 UTC; the Friends board and duels share that 168-hour window.
const WEEK_START = `(to_date($2, 'IYYY-"W"IW')::timestamp AT TIME ZONE 'UTC')`;

const toDuel = (r: Row): WeeklyDuel => ({
  id: String(r.id), weekKey: String(r.week_key), challengerId: String(r.challenger_id), opponentId: String(r.opponent_id),
  endsAt: Number(r.ends_ms), status: r.status as WeeklyDuel['status'], idempotencyKey: String(r.idempotency_key),
  createdAt: Number(r.created_ms),
  ...(r.accepted_ms === null ? {} : { acceptedAt: Number(r.accepted_ms) }),
  ...(r.ended_ms === null ? {} : { endedAt: Number(r.ended_ms) }),
  ...(r.winner_id === null ? {} : { winnerId: String(r.winner_id) }),
});
const at = (ms: number | undefined) => (ms === undefined ? null : new Date(ms));

const toResult = (r: Row): DuelResult => {
  const winnerId = (r.winner_id as string | null) ?? null;
  return {
    duelId: String(r.id), weekKey: String(r.week_key), challengerId: String(r.challenger_id), opponentId: String(r.opponent_id),
    challengerXp: Number(r.challenger_xp), opponentXp: Number(r.opponent_xp), winnerId,
    outcome: winnerId === null ? 'tie' : winnerId === r.challenger_id ? 'challenger' : 'opponent',
    decidedAt: new Date(Number(r.decided_ms)).toISOString(), isolation: r.isolation_level as DuelResult['isolation'],
  };
};

function duelTx(q: Queryable): DuelTx {
  return {
    async lockDuel(duelId) {
      const { rows } = await q.query(`SELECT ${DUEL_COLS} FROM weekly_duels WHERE id = $1 FOR UPDATE`, [duelId]);
      return rows[0] ? toDuel(rows[0]) : null;
    },
    async getResult(duelId) {
      const { rows } = await q.query(
        `SELECT d.id, d.week_key, d.challenger_id, d.opponent_id, r.challenger_xp, r.opponent_xp, r.winner_id, r.isolation_level,
          ${ms('r.decided_at')} AS decided_ms FROM duel_results r JOIN weekly_duels d ON d.id = r.duel_id WHERE r.duel_id = $1`, [duelId]);
      return rows[0] ? toResult(rows[0]) : null;
    },
    async sumWeeklyXp(playerId, weekKey, since) {
      const { rows } = await q.query(
        `SELECT COALESCE(SUM(xp), 0)::int AS xp FROM xp_grants
         WHERE player_id = $1 AND granted_at >= ${WEEK_START} AND granted_at < ${WEEK_START} + interval '7 days'
           AND granted_at >= $3`, [playerId, weekKey, new Date(since)]);
      return Number(rows[0]?.xp ?? 0);
    },
    async saveResult(r) {
      await q.query(
        `INSERT INTO duel_results (duel_id, challenger_xp, opponent_xp, winner_id, decided_at, isolation_level) VALUES ($1, $2, $3, $4, $5, $6)`,
        [r.duelId, r.challengerXp, r.opponentXp, r.winnerId, new Date(r.decidedAt), r.isolation]);
      await q.query("UPDATE weekly_duels SET status = 'settled', ended_at = $2, winner_id = $3 WHERE id = $1",
        [r.duelId, new Date(r.decidedAt), r.winnerId]);
    },
    async saveLifecycle(d) {
      await q.query('UPDATE weekly_duels SET status = $2, accepted_at = $3, ended_at = $4, winner_id = $5 WHERE id = $1',
        [d.id, d.status, at(d.acceptedAt), at(d.endedAt), d.winnerId ?? null]);
    },
    async enqueueOutbox(event) {
      await q.query('INSERT INTO outbox (topic, payload, created_at) VALUES ($1, $2, $3)',
        [event.type, JSON.stringify(event.payload), new Date(event.payload.decidedAt)]);
    },
  };
}

/**
 * Postgres DuelStore on `weekly_duels` and `duel_results` (services/api/db/duels.sql). `create` is idempotent on the
 * client's key, and the pair-per-week unique index turns a second duel for the pair into `DuelPairTakenError`.
 * `tx` runs settlement at the isolation the caller names (SERIALIZABLE), so the result, the `settled` status and the
 * `duel.decided` outbox row commit together; the `duel_results` primary key backs that up.
 */
export function createPgDuelStore(db: Db): DuelStore {
  return {
    async create(duel) {
      // Lazy expiry (§5): a pending challenge past its accept deadline stops holding the pair's open slot this week.
      await db.query(
        `UPDATE weekly_duels SET status = 'expired', ended_at = $4
          WHERE week_key = $1 AND LEAST(challenger_id, opponent_id) = LEAST($2, $3) AND GREATEST(challenger_id, opponent_id) = GREATEST($2, $3)
            AND status = 'pending' AND LEAST(created_at + $5 * interval '1 millisecond', ends_at) <= $4`,
        [duel.weekKey, duel.challengerId, duel.opponentId, new Date(duel.createdAt), DUEL_ACCEPT_WINDOW_MS]);
      const ins = await db.query(
        `INSERT INTO weekly_duels (id, week_key, challenger_id, opponent_id, ends_at, status, idempotency_key, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING RETURNING ${DUEL_COLS}`,
        [duel.id, duel.weekKey, duel.challengerId, duel.opponentId, new Date(duel.endsAt), duel.status, duel.idempotencyKey,
          new Date(duel.createdAt)]);
      if (ins.rows[0]) return toDuel(ins.rows[0]);
      const hit = await db.query(`SELECT ${DUEL_COLS} FROM weekly_duels WHERE challenger_id = $1 AND idempotency_key = $2`,
        [duel.challengerId, duel.idempotencyKey]);
      if (!hit.rows[0]) throw new DuelPairTakenError();
      return toDuel(hit.rows[0]);
    },
    async lapsedPending(now, limit) {
      const { rows } = await db.query(
        `SELECT id FROM weekly_duels WHERE status = 'pending' AND LEAST(created_at + $2 * interval '1 millisecond', ends_at) <= $1
          ORDER BY created_at, id LIMIT $3`, [new Date(now), DUEL_ACCEPT_WINDOW_MS, limit]);
      return rows.map((r) => String(r.id));
    },
    tx: (isolation, fn) => db.tx((q) => fn(duelTx(q)), { isolation }),
  };
}
