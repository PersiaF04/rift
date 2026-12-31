import { xpFor, type Effort, type TaskType } from '@rift/rules';
import type { Db } from '../../api/src/db/ports.ts';
import { grantOnce } from '../../api/src/modules/progression/ledger.ts';
import type { VerdictMessage, VerdictSink } from './judge.ts';

/** The contract's cap on a verdict reason (`VerdictSchema.reason`, packages/contracts verdict.ts). */
export const MAX_VERDICT_REASON = 280;

/** What a rejection keeps of the vendor's reason: trimmed and capped, or null when there is none to show. */
export function storedReason(msg: Pick<VerdictMessage, 'approved' | 'reason'>): string | null {
  const reason = msg.approved ? '' : (msg.reason ?? '').trim();
  return reason ? Array.from(reason).slice(0, MAX_VERDICT_REASON).join('') : null;
}

/** Postgres verdict consumer, run after the model call. One SERIALIZABLE tx moves the proof out of `pending_verification`
 *  (keeping a rejection's reason for `GET /v1/proofs/:proofId/verdict`), pays XP once via `xp_grants` when approved and appends a `proof.verdict` outbox row for future consumers
 *  (no consumer reads it in this repo yet; the outbox is append-only, so the row is harmless).
 *  The conditional UPDATE dedupes redelivery: a proof that already left pending is a no-op, so the job still acks. */
export function createPgVerdictSink(db: Db, now: () => number = Date.now): VerdictSink {
  return {
    async deliver(msg: VerdictMessage) {
      await db.tx(async (tx) => {
        const status = msg.approved ? 'approved' : 'rejected';
        const { rows } = await tx.query(
          `UPDATE proofs SET status = $2, verdict_reason = $3 WHERE id = $1 AND status = 'pending_verification'
           RETURNING player_id, task_type, effort`,
          [msg.proofId, status, storedReason(msg)]);
        const p = rows[0];
        if (!p) return;
        const at = now();
        const xp = msg.approved ? xpFor(p.task_type as TaskType, Number(p.effort) as Effort) : 0;
        const paid = xp > 0 && await grantOnce(tx, { proofId: msg.proofId, playerId: String(p.player_id), xp, source: 'verdict', now: at });
        await tx.query('INSERT INTO outbox (topic, payload, created_at) VALUES ($1, $2, $3)', ['proof.verdict', JSON.stringify({
          messageId: msg.messageId, proofId: msg.proofId, playerId: String(p.player_id), status, vendorId: msg.vendorId, xpAwarded: paid ? xp : 0,
        }), new Date(at)]);
      }, { isolation: 'SERIALIZABLE' });
    },
  };
}
