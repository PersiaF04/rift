import type { Effort, PlayEvent, TaskType } from '@rift/rules';
import type { Db } from '../../db/ports.ts';

/** A play event plus what names it in the Echo gallery: the Rift a clear was for, the rank a passed trial reached. */
export type HistoryEvent = PlayEvent & { riftId?: string; rank?: string };

/** Narrow read port: a player's events oldest first, so Echo rules keep the earliest moments. Null for unknown players. */
export interface PlayHistory { read(playerId: string): Promise<HistoryEvent[] | null> }

const iso = (v: unknown): string => new Date(v as string | Date).toISOString();

/**
 * Postgres PlayHistory. A clear is a paid proof (`xp_grants`, one per proof) at the time it was paid, with the
 * proof's Rift, task type and effort; a passed Rank Trial is a `rank_trial_pass` at `passed_at`. Proofs don't store
 * their proof kind or the player's local hour yet, so those fields stay unset and hour rules read UTC. Both reads
 * share one REPEATABLE READ snapshot.
 */
export function createPgPlayHistory(db: Db): PlayHistory {
  return {
    read: (playerId) => db.tx(async (tx) => {
      const player = await tx.query('SELECT 1 FROM players WHERE id = $1', [playerId]);
      if (player.rows.length === 0) return null;
      const clears = await tx.query(
        `SELECT g.proof_id, g.granted_at, p.rift_id, p.task_type, p.effort
           FROM xp_grants g JOIN proofs p ON p.id = g.proof_id WHERE g.player_id = $1`,
        [playerId],
      );
      const trials = await tx.query(
        "SELECT id, target_rank, passed_at FROM rank_trials WHERE player_id = $1 AND status = 'passed' AND passed_at IS NOT NULL",
        [playerId],
      );
      const events: HistoryEvent[] = [
        ...clears.rows.map((r): HistoryEvent => ({
          id: String(r.proof_id), kind: 'rift_clear', at: iso(r.granted_at), riftId: String(r.rift_id),
          taskType: r.task_type as TaskType, effort: Number(r.effort) as Effort,
        })),
        ...trials.rows.map((r): HistoryEvent => ({
          id: String(r.id), kind: 'rank_trial_pass', at: iso(r.passed_at), rank: String(r.target_rank),
        })),
      ];
      return events.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    }, { isolation: 'REPEATABLE READ' }),
  };
}
