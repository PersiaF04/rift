import { AsyncLocalStorage } from 'node:async_hooks';
import type { Effort, Rank, TargetRank, TaskType, TrialStatus } from '@rift/rules';
import type { Db, Queryable, Row } from '../../db/ports.ts';
import type { TrialRecord, TrialStore } from './trial-store.ts';

const ms = (col: string) => `round(extract(epoch from ${col}) * 1000)::float8`;
const date = (v: number | null) => (v === null ? null : new Date(v));
/** A player's rank: the highest passed trial's target (ranks only rise), so equal `passed_at` stamps can't regress it. */
export const passedRankSql = (player: string) => `(SELECT target_rank FROM rank_trials WHERE player_id = ${player} AND status = 'passed'
  ORDER BY array_position(ARRAY['E', 'D', 'C', 'B', 'A', 'S'], target_rank) DESC LIMIT 1)`;
const COLS = `id, player_id, from_rank, target_rank, status, start_key,
  ${ms('started_at')} AS started_ms, ${ms('expires_at')} AS expires_ms, ${ms('passed_at')} AS passed_ms`;

/**
 * Postgres TrialStore on `rank_trials` and `rank_trial_tasks`. `tx` takes `SELECT ... FOR UPDATE` on the player's
 * row, so one player's trial calls run one at a time; the `UNIQUE (player_id, start_key)` and partial
 * `rank_trials_one_open_per_player` constraints back that up. Pass `inIdempotentTx(db)` so a start commits with its
 * Idempotency-Key reply. Rank is derived from the highest passed trial (`passedRankSql`, shared with the progress reader), so a pass
 * stores the trial and its `progression.rank_promoted` outbox row in the same transaction; no player column moves.
 * `approved_at` is `clock_timestamp()`, taken after the player lock, so tasks stamp in the order they were approved:
 * `now()` is the transaction's start and a later-locking transaction can start first. A pass also stores its
 * `passing_proof_id`, which the verdict's `rankUp` reads, so no reader infers the passing proof from timestamps.
 */
export function createPgTrialStore(db: Db): TrialStore {
  const current = new AsyncLocalStorage<Queryable>();
  const q = (): Queryable => current.getStore() ?? db;

  async function load(where: string, params: unknown[]): Promise<TrialRecord | null> {
    const row = (await q().query(`SELECT ${COLS} FROM rank_trials WHERE ${where} LIMIT 1`, params)).rows[0];
    if (!row) return null;
    // Task ids are t1..tN in set order: sort by length first so t10 follows t9.
    const tasks = await q().query(
      `SELECT task_id, task_type, effort, proof_id, approved_at IS NOT NULL AS approved FROM rank_trial_tasks
       WHERE trial_id = $1 ORDER BY length(task_id), task_id`, [row.id]);
    return toRecord(row, tasks.rows);
  }

  async function save(trial: TrialRecord): Promise<void> {
    await q().query(
      `INSERT INTO rank_trials (id, player_id, from_rank, target_rank, status, start_key, started_at, expires_at, passed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, passed_at = EXCLUDED.passed_at`,
      [trial.id, trial.playerId, trial.fromRank, trial.targetRank, trial.status, trial.startKey,
        date(trial.startedAt), date(trial.expiresAt), date(trial.passedAt)]);
    for (const t of trial.tasks) {
      await q().query(
        `INSERT INTO rank_trial_tasks (trial_id, task_id, task_type, effort, proof_id, approved_at)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $6 THEN clock_timestamp() END)
         ON CONFLICT (trial_id, task_id) DO UPDATE SET proof_id = EXCLUDED.proof_id,
           approved_at = CASE WHEN $6 THEN COALESCE(rank_trial_tasks.approved_at, clock_timestamp()) END`,
        [trial.id, t.id, t.taskType, t.effort, t.proofId, t.status === 'approved']);
    }
  }

  return {
    tx: (playerId, fn) => db.tx((tx) => current.run(tx, async () => {
      await tx.query('SELECT 1 FROM players WHERE id = $1 FOR UPDATE', [playerId]);
      return fn();
    }), { isolation: 'READ COMMITTED' }),
    async getPlayer(playerId) {
      const r = await q().query(
        `SELECT ${passedRankSql('p.id')} AS rank,
                (SELECT COALESCE(SUM(xp), 0)::int FROM xp_grants WHERE player_id = p.id) AS total
         FROM players p WHERE p.id = $1`, [playerId]);
      const row = r.rows[0];
      return row ? { rank: (row.rank as Rank | null) ?? 'E', totalXp: Number(row.total) } : null;
    },
    findByStartKey: (playerId, startKey) => load('player_id = $1 AND start_key = $2', [playerId, startKey]),
    findOpen: (playerId) => load("player_id = $1 AND status = 'open'", [playerId]),
    findById: (trialId) => load('id = $1', [trialId]),
    saveTrial: save,
    async commitPass(trial, _nextState, event, passingProofId) {
      await save(trial);
      await q().query('UPDATE rank_trials SET passing_proof_id = $2 WHERE id = $1', [trial.id, passingProofId]);
      await q().query('INSERT INTO outbox (topic, payload, created_at) VALUES ($1, $2, $3)',
        [event.kind, JSON.stringify(event), new Date(event.at)]);
    },
  };
}

function toRecord(row: Row, tasks: Row[]): TrialRecord {
  return {
    id: String(row.id), playerId: String(row.player_id), fromRank: row.from_rank as Rank,
    targetRank: row.target_rank as TargetRank, status: row.status as TrialStatus, startKey: String(row.start_key),
    startedAt: Number(row.started_ms), expiresAt: Number(row.expires_ms),
    passedAt: row.passed_ms == null ? null : Number(row.passed_ms),
    tasks: tasks.map((t) => ({
      id: String(t.task_id), taskType: t.task_type as TaskType, effort: Number(t.effort) as Effort,
      status: t.approved === true ? 'approved' : 'pending', proofId: (t.proof_id as string | null) ?? null,
    })),
  };
}
