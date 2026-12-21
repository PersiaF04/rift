import { xpFor, type TaskType } from '@rift/rules';
import type { OutboxRow } from './submit.ts';
import type { ProofRecord, ProofStatus } from './types.ts';

export type VerdictInput = { messageId: string; proofId: string; approved: boolean; vendorId: string; reason?: string };
export type AwardRecord = { proofId: string; playerId: string; xp: number; source: string; createdAt: number };
export type LedgerRow = { playerId: string; proofId: string; xp: number; createdAt: number };

export type RecordVerdictResult =
  | { ok: true; status: ProofStatus; xpAwarded: number; duplicate: boolean }
  | { ok: false; error: 'not_found' };

export type WireVerdict =
  | { proofId: string; status: 'pending_verification' }
  | { proofId: string; status: 'approved'; xpAwarded: number }
  | { proofId: string; status: 'rejected'; reason: string; appealable: true };

/** Port: SERIALIZABLE + FOR UPDATE verdict & award transaction, deduped on messageId and proofId. */
export interface AwardStore {
  applyVerdict(
    input: VerdictInput,
    gatedTaskTypes: ReadonlySet<TaskType>,
    now: number,
  ): Promise<RecordVerdictResult>;
}

export function createMemoryAwardStore(proofs: Map<string, ProofRecord>, outbox: OutboxRow[]) {
  const processed = new Set<string>();
  const awards = new Map<string, AwardRecord>();
  const ledger: LedgerRow[] = [];
  const reasons = new Map<string, string>();
  let lock = Promise.resolve();

  const grantOnce = (proof: ProofRecord, source: string, now: number): number => {
    if (awards.has(proof.id)) return 0;
    const xp = xpFor(proof.taskType, proof.effort);
    awards.set(proof.id, { proofId: proof.id, playerId: proof.playerId, xp, source, createdAt: now });
    ledger.push({ playerId: proof.playerId, proofId: proof.id, xp, createdAt: now });
    outbox.push({ topic: 'xp.awarded', payload: { proofId: proof.id, playerId: proof.playerId, xp }, createdAt: now });
    return xp;
  };

  const store: AwardStore = {
    applyVerdict(input, gatedTaskTypes, now) {
      const run = async (): Promise<RecordVerdictResult> => {
        const proof = proofs.get(input.proofId);
        if (!proof) return { ok: false, error: 'not_found' };
        if (processed.has(input.messageId)) return { ok: true, status: proof.status, xpAwarded: 0, duplicate: true };
        processed.add(input.messageId);
        if (proof.status !== 'pending_verification' && proof.status !== 'appealed') {
          return { ok: true, status: proof.status, xpAwarded: 0, duplicate: true };
        }
        if (!input.approved) {
          proof.status = 'rejected';
          if (input.reason) reasons.set(proof.id, input.reason);
          return { ok: true, status: 'rejected', xpAwarded: 0, duplicate: false };
        }
        if (!gatedTaskTypes.has(proof.taskType)) {
          proof.status = 'awaiting_confirmation';
          return { ok: true, status: 'awaiting_confirmation', xpAwarded: 0, duplicate: false };
        }
        proof.status = 'approved';
        const xpAwarded = grantOnce(proof, input.vendorId, now);
        return { ok: true, status: 'approved', xpAwarded, duplicate: false };
      };
      const next = lock.then(run, run);
      lock = next.then(() => undefined, () => undefined);
      return next;
    },
  };
  return { store, processed, awards, ledger, reasons, grantOnce };
}

export type AwardDeps = { store: AwardStore; gatedTaskTypes?: ReadonlySet<TaskType>; now: () => number };

/** Default verification gate is empty until #8 measures per-task accuracy. */
export function recordVerdict(deps: AwardDeps, input: VerdictInput): Promise<RecordVerdictResult> {
  return deps.store.applyVerdict(input, deps.gatedTaskTypes ?? new Set(), deps.now());
}

/** Maps internal statuses (including awaiting_confirmation) to client wire verdicts. */
export function toWireVerdict(proof: ProofRecord, award?: AwardRecord, reason = 'rejected'): WireVerdict {
  if (proof.status === 'approved') return { proofId: proof.id, status: 'approved', xpAwarded: award?.xp ?? 0 };
  if (proof.status === 'rejected') return { proofId: proof.id, status: 'rejected', reason, appealable: true };
  return { proofId: proof.id, status: 'pending_verification' };
}
