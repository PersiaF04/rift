import type { Queryable } from '../../db/ports.ts';
import type { AppealStatus } from './appeals.ts';
import type { ProofStatus } from './types.ts';
import type { VerdictReader } from './verdict-routes.ts';

type Row = {
  id: string; player_id: string; status: ProofStatus; verdict_reason: string | null; xp: number | null;
  appeal_id: string | null; appeal_status: AppealStatus | null; appeal_xp: number | null;
};

/**
 * A proof's verdict from `proofs`, its `xp_grants` row and its one appeal (`appeals.proof_id` is unique). One read-only
 * statement sees a single snapshot, so READ COMMITTED is enough: the sink and the appeal decide write in their own txs.
 */
export function createPgVerdictReader(db: Queryable): VerdictReader {
  return {
    async find(proofId) {
      const { rows } = await db.query<Row>(
        `SELECT p.id, p.player_id, p.status, p.verdict_reason, g.xp, a.appeal_id, a.status AS appeal_status, a.xp_awarded AS appeal_xp
           FROM proofs p LEFT JOIN xp_grants g ON g.proof_id = p.id AND g.source = 'verdict'
           LEFT JOIN appeals a ON a.proof_id = p.id
          WHERE p.id = $1`, [proofId]);
      const r = rows[0];
      if (!r) return null;
      return {
        proofId: r.id, playerId: r.player_id, status: r.status, reason: r.verdict_reason, xpAwarded: Number(r.xp ?? 0),
        appeal: r.appeal_id && r.appeal_status ? { appealId: r.appeal_id, status: r.appeal_status, xpAwarded: Number(r.appeal_xp ?? 0) } : null,
      };
    },
  };
}
