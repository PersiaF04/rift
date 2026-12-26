import type { Effort, TaskType } from '@rift/rules';
import type { Queryable } from '../../db/ports.ts';
import type { AppealProof } from './appeals.ts';
import type { ProofLookup } from './appeal-routes.ts';

type Row = { id: string; player_id: string; status: string; task_type: TaskType; effort: number; household_id: string | null };
/** Only a rejected proof can be appealed; every other intake state (awaiting confirmation, appealed) reads as pending. */
const appealStatus = (s: string): AppealProof['status'] => (s === 'rejected' || s === 'approved' ? s : 'pending_verification');

/**
 * The proof an appeal is about, from `proofs` (services/api/db/proof.sql), with the owner's open household (so the
 * server routes the appeal to housemates, else the council). One read-only statement; `raiseAppeal`'s insert and the
 * appeals unique constraints settle any race, so READ COMMITTED is enough.
 */
export function createPgProofLookup(db: Queryable): ProofLookup {
  return {
    async find(proofId) {
      const { rows } = await db.query<Row>(
        `SELECT p.id, p.player_id, p.status, p.task_type, p.effort,
                (SELECT m.household_id::text FROM members m JOIN households h ON h.id = m.household_id
                  WHERE m.player_id = p.player_id AND h.closed_at IS NULL ORDER BY m.joined_at DESC LIMIT 1) AS household_id
           FROM proofs p WHERE p.id = $1`, [proofId]);
      const r = rows[0];
      if (!r) return null;
      return {
        proofId: r.id, playerId: r.player_id, status: appealStatus(r.status), taskType: r.task_type, effort: r.effort as Effort,
        ...(r.household_id ? { householdId: r.household_id } : {}),
      };
    },
  };
}
