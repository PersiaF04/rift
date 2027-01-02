import type { Rank } from '@rift/rules';
import type { Queryable } from '../../db/ports.ts';
import type { AppealStatus } from './appeals.ts';
import type { ProofStatus } from './types.ts';
import type { VerdictReader } from './verdict-routes.ts';

type Row = {
  id: string; player_id: string; status: ProofStatus; verdict_reason: string | null; xp: number | null;
  appeal_id: string | null; appeal_status: AppealStatus | null; appeal_xp: number | null; rank_up: Rank | null;
};

/** The rank a proof reached: the target of the passed trial that stored it as `passing_proof_id` when it passed. */
const RANK_UP_SQL = `(SELECT t.target_rank FROM rank_trials t WHERE t.passing_proof_id = p.id AND t.status = 'passed' LIMIT 1)`;

/**
 * A proof's verdict from `proofs`, its `xp_grants` row, its one appeal (`appeals.proof_id` is unique) and any rank its
 * trial task reached. One read-only statement sees a single snapshot, so READ COMMITTED is enough: the sink, the
 * appeal decide and the trial write in their own txs.
 */
export function createPgVerdictReader(db: Queryable): VerdictReader {
  return {
    async find(proofId) {
      const { rows } = await db.query<Row>(
        `SELECT p.id, p.player_id, p.status, p.verdict_reason, g.xp, a.appeal_id, a.status AS appeal_status, a.xp_awarded AS appeal_xp,
                ${RANK_UP_SQL} AS rank_up
           FROM proofs p LEFT JOIN xp_grants g ON g.proof_id = p.id AND g.source = 'verdict'
           LEFT JOIN appeals a ON a.proof_id = p.id
          WHERE p.id = $1`, [proofId]);
      const r = rows[0];
      if (!r) return null;
      return {
        proofId: r.id, playerId: r.player_id, status: r.status, reason: r.verdict_reason, xpAwarded: Number(r.xp ?? 0),
        appeal: r.appeal_id && r.appeal_status ? { appealId: r.appeal_id, status: r.appeal_status, xpAwarded: Number(r.appeal_xp ?? 0) } : null,
        rankUp: r.rank_up,
      };
    },
  };
}
