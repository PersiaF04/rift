import { xpFor } from '@rift/rules';
import type { Effort, TaskType } from '@rift/rules';
import type { Db, Isolation, Row } from '../../db/ports.ts';
import { grantOnce } from '../progression/index.ts';
import { decisionError } from './appeals.ts';
import type { AppealRecord, AppealRoute, AppealStatus, AppealStore, XpAward } from './appeals.ts';
import { onlyRow } from '../../db/rows.ts';

/** Decide is a read-then-write race (two housemates tap at once): SERIALIZABLE plus FOR UPDATE and the award uniques (DDIA 8). */
export const APPEAL_DECIDE_ISOLATION: Isolation = 'SERIALIZABLE';

const COLS = `appeal_id, proof_id, player_id, idempotency_key, route, household_id, task_type, effort, status,
  round(extract(epoch from created_at) * 1000)::float8 AS created_ms, round(extract(epoch from decided_at) * 1000)::float8 AS decided_ms,
  decided_by, decider_kind, reason, xp_awarded`;

const toRecord = (r: Row): AppealRecord => {
  const rec: AppealRecord = {
    appealId: r.appeal_id as string, proofId: r.proof_id as string, playerId: r.player_id as string,
    idempotencyKey: r.idempotency_key as string, route: r.route as AppealRoute, taskType: r.task_type as TaskType,
    effort: Number(r.effort) as Effort, status: r.status as AppealStatus, createdAt: Number(r.created_ms), xpAwarded: Number(r.xp_awarded),
  };
  if (r.household_id != null) rec.householdId = r.household_id as string;
  if (r.decided_ms != null) rec.decidedAt = Number(r.decided_ms);
  if (r.decided_by != null) rec.decidedBy = r.decided_by as string;
  if (r.decider_kind != null) rec.deciderKind = r.decider_kind as AppealRoute;
  if (r.reason != null) rec.reason = r.reason as string;
  return rec;
};

const toAward = (r: Row): XpAward => ({
  appealId: r.appeal_id as string, proofId: r.proof_id as string, playerId: r.player_id as string,
  xp: Number(r.xp), awardedAt: Number(r.awarded_ms),
});

/** Postgres AppealStore over the `appeals` and `appeal_xp_awards` tables (services/api/db/appeals.sql). */
export function createPgAppealStore(db: Db): AppealStore {
  return {
    async createOrGet(rec) {
      return db.tx(async (tx) => {
        const ins = await tx.query(
          `INSERT INTO appeals (appeal_id, proof_id, player_id, idempotency_key, route, household_id, task_type, effort, status, created_at, xp_awarded)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'open', to_timestamp($9::float8 / 1000), 0)
           ON CONFLICT DO NOTHING RETURNING ${COLS}`,
          [rec.appealId, rec.proofId, rec.playerId, rec.idempotencyKey, rec.route, rec.householdId ?? null, rec.taskType, rec.effort, rec.createdAt],
        );
        if (ins.rows[0]) return { ok: true, appeal: toRecord(ins.rows[0]), created: true };
        const byKey = await tx.query(`SELECT ${COLS} FROM appeals WHERE idempotency_key = $1`, [rec.idempotencyKey]);
        if (byKey.rows[0]) {
          const hit = toRecord(byKey.rows[0]);
          return hit.proofId === rec.proofId && hit.playerId === rec.playerId ? { ok: true, appeal: hit, created: false } : { ok: false, error: 'idempotency_conflict' };
        }
        const byProof = await tx.query(`SELECT ${COLS} FROM appeals WHERE proof_id = $1`, [rec.proofId]);
        return { ok: true, appeal: toRecord(onlyRow(byProof.rows, 'appeal by proof')), created: false };
      }, { isolation: 'READ COMMITTED' });
    },
    async listOpen(filter) {
      const { rows } = await db.query(
        `SELECT ${COLS} FROM appeals WHERE status = 'open' AND route = $1 AND ($1 <> 'housemate' OR household_id = $2)
         AND ($3::text IS NULL OR player_id <> $3) ORDER BY created_at, appeal_id`,
        [filter.route, filter.householdId ?? null, filter.excludePlayerId ?? null],
      );
      return rows.map(toRecord);
    },
    async decide({ appealId, outcome, deciderId, deciderKind, reason, now }) {
      return db.tx(async (tx) => {
        const cur = await tx.query(`SELECT ${COLS} FROM appeals WHERE appeal_id = $1 FOR UPDATE`, [appealId]);
        if (!cur.rows[0]) return { ok: false, error: 'not_found' };
        const a = toRecord(cur.rows[0]);
        const error = decisionError(a, { outcome, deciderId, deciderKind });
        if (error) return { ok: false, error };
        let xpAward: XpAward | null = null;
        // The proof's single XP grant is shared with the verdict path: an overturn pays only if nothing has paid yet.
        if (outcome === 'overturned' && await grantOnce(tx, { proofId: a.proofId, playerId: a.playerId, xp: xpFor(a.taskType, a.effort), source: 'appeal', now })) {
          const award = await tx.query(
            `INSERT INTO appeal_xp_awards (appeal_id, proof_id, player_id, xp, awarded_at) VALUES ($1, $2, $3, $4, to_timestamp($5::float8 / 1000))
             ON CONFLICT DO NOTHING RETURNING appeal_id, proof_id, player_id, xp, round(extract(epoch from awarded_at) * 1000)::float8 AS awarded_ms`,
            [a.appealId, a.proofId, a.playerId, xpFor(a.taskType, a.effort), now],
          );
          xpAward = award.rows[0] ? toAward(award.rows[0]) : null;
        }
        const upd = await tx.query(
          `UPDATE appeals SET status = $2, decided_at = to_timestamp($3::float8 / 1000), decided_by = $4, decider_kind = $5, reason = $6, xp_awarded = $7
           WHERE appeal_id = $1 RETURNING ${COLS}`,
          [appealId, outcome, now, deciderId, deciderKind, reason, xpAward?.xp ?? 0],
        );
        return { ok: true, appeal: toRecord(onlyRow(upd.rows, 'appeal decide')), xpAward };
      }, { isolation: APPEAL_DECIDE_ISOLATION });
    },
    async get(appealId) {
      const { rows } = await db.query(`SELECT ${COLS} FROM appeals WHERE appeal_id = $1`, [appealId]);
      return rows[0] ? toRecord(rows[0]) : null;
    },
    async listForPlayer(playerId) {
      const { rows } = await db.query(
        `SELECT ${COLS} FROM appeals WHERE player_id = $1 ORDER BY coalesce(decided_at, created_at) DESC, appeal_id`,
        [playerId],
      );
      return rows.map(toRecord);
    },
    async listAwards() {
      const { rows } = await db.query(`SELECT appeal_id, proof_id, player_id, xp, round(extract(epoch from awarded_at) * 1000)::float8 AS awarded_ms FROM appeal_xp_awards ORDER BY awarded_at, appeal_id`);
      return rows.map(toAward);
    },
  };
}
