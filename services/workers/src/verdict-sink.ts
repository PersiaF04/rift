import { xpFor, type Effort, type TaskType } from '@rift/rules';
import type { Db } from '../../api/src/db/ports.ts';
import { grantOnce } from '../../api/src/modules/progression/ledger.ts';
import type { VerdictMessage, VerdictSink } from './judge.ts';

/** Postgres verdict consumer, run after the model call. One SERIALIZABLE tx moves the proof out of `pending_verification`,
 *  pays XP once via `xp_grants` when approved and appends a `proof.verdict` outbox row for future consumers
 *  (no consumer reads it in this repo yet; the outbox is append-only, so the row is harmless).
 *  The conditional UPDATE dedupes redelivery: a proof that already left pending is a no-op, so the job still acks. */
export function createPgVerdictSink(db: Db, now: () => number = Date.now): VerdictSink {
  return {
    async deliver(msg: VerdictMessage) {
      await db.tx(async (tx) => {
        const status = msg.approved ? 'approved' : 'rejected';
        const { rows } = await tx.query(
          `UPDATE proofs SET status = $2 WHERE id = $1 AND status = 'pending_verification' RETURNING player_id, task_type, effort`,
          [msg.proofId, status]);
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
