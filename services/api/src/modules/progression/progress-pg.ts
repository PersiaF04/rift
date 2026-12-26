import { applyStatDelta, emptyStats, retryAllowedAt, statsForTask } from '@rift/rules';
import type { Effort, Rank, Stats, TaskType } from '@rift/rules';
import type { Queryable } from '../../db/ports.ts';
import type { PlayerProgress, ProgressReader } from './status-routes.ts';
import { passedRankSql } from './trial-store-pg.ts';

const ms = (col: string) => `round(extract(epoch from ${col}) * 1000)::float8`;

/**
 * Postgres ProgressReader. XP is the `xp_grants` ledger (one grant per proof); stats come from the paid proofs'
 * task type and effort; rank only moves through a passed Rank Trial. An open trial past its deadline counts as
 * expired before any sweep marks it, so its cooldown applies at once. Every read is one statement, so it sees one
 * snapshot at any isolation level and can run inside a keyed route's READ COMMITTED transaction (`inIdempotentTx`).
 */
export function createPgProgressReader(db: Queryable, now: () => number): ProgressReader {
  return {
    async read(playerId) {
      const { rows: [t] } = await db.query(
        `SELECT
           (SELECT COALESCE(SUM(xp), 0)::int FROM xp_grants WHERE player_id = $1) AS total,
           (SELECT COALESCE(json_agg(json_build_object('task_type', p.task_type, 'effort', p.effort)), '[]'::json)
              FROM xp_grants g JOIN proofs p ON p.id = g.proof_id WHERE g.player_id = $1) AS paid,
           ${passedRankSql('$1')} AS rank,
           EXISTS (SELECT 1 FROM rank_trials WHERE player_id = $1 AND status = 'open' AND expires_at > to_timestamp($2::float8 / 1000)) AS open,
           (SELECT ${ms('max(expires_at)')} FROM rank_trials WHERE player_id = $1
              AND (status = 'expired' OR (status = 'open' AND expires_at <= to_timestamp($2::float8 / 1000)))) AS expired_ms
         FROM players WHERE id = $1`,
        [playerId, now()],
      );
      if (!t) return null;
      const stats = (t.paid as { task_type: TaskType; effort: number }[]).reduce<Stats>(
        (acc, r) => applyStatDelta(acc, statsForTask(r.task_type, Number(r.effort) as Effort)),
        emptyStats(),
      );
      const progress: PlayerProgress = {
        rank: (t.rank as Rank | null) ?? 'E', totalXp: Number(t.total), stats, openTrial: t.open === true,
      };
      if (t.expired_ms != null) progress.cooldownUntil = retryAllowedAt(Number(t.expired_ms));
      return progress;
    },
  };
}
