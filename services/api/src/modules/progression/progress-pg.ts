import { applyStatDelta, emptyStats, retryAllowedAt, statsForTask } from '@rift/rules';
import type { Effort, Rank, Stats, TaskType } from '@rift/rules';
import type { Db } from '../../db/ports.ts';
import type { PlayerProgress, ProgressReader } from './status-routes.ts';

const ms = (col: string) => `round(extract(epoch from ${col}) * 1000)::float8`;

/**
 * Postgres ProgressReader. XP is the `xp_grants` ledger (one grant per proof); stats come from the paid proofs'
 * task type and effort; rank only moves through a passed Rank Trial. An open trial past its deadline counts as
 * expired before any sweep marks it, so its cooldown applies at once. All reads share one REPEATABLE READ snapshot.
 */
export function createPgProgressReader(db: Db, now: () => number): ProgressReader {
  return {
    read: (playerId) => db.tx(async (tx) => {
      const player = await tx.query('SELECT 1 FROM players WHERE id = $1', [playerId]);
      if (player.rows.length === 0) return null;
      const xp = await tx.query('SELECT COALESCE(SUM(xp), 0)::int AS total FROM xp_grants WHERE player_id = $1', [playerId]);
      const paid = await tx.query(
        'SELECT p.task_type, p.effort FROM xp_grants g JOIN proofs p ON p.id = g.proof_id WHERE g.player_id = $1',
        [playerId],
      );
      const trials = await tx.query(
        `SELECT
           (SELECT target_rank FROM rank_trials WHERE player_id = $1 AND status = 'passed' ORDER BY passed_at DESC LIMIT 1) AS rank,
           EXISTS (SELECT 1 FROM rank_trials WHERE player_id = $1 AND status = 'open' AND expires_at > to_timestamp($2::float8 / 1000)) AS open,
           (SELECT ${ms('max(expires_at)')} FROM rank_trials WHERE player_id = $1
              AND (status = 'expired' OR (status = 'open' AND expires_at <= to_timestamp($2::float8 / 1000)))) AS expired_ms`,
        [playerId, now()],
      );
      const [t] = trials.rows, [total] = xp.rows;
      if (!t || !total) throw new Error('progress aggregate returned no row');
      const stats = paid.rows.reduce<Stats>(
        (acc, r) => applyStatDelta(acc, statsForTask(r.task_type as TaskType, Number(r.effort) as Effort)),
        emptyStats(),
      );
      const progress: PlayerProgress = {
        rank: (t.rank as Rank | null) ?? 'E', totalXp: Number(total.total), stats, openTrial: t.open === true,
      };
      if (t.expired_ms != null) progress.cooldownUntil = retryAllowedAt(Number(t.expired_ms));
      return progress;
    }, { isolation: 'REPEATABLE READ' }),
  };
}
