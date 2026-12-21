import { randomUUID } from 'node:crypto';
import type { JudgeJob, ProofRecord } from './types.ts';

export type AppealReceipt = { appealId: string; proofId: string };
export type AppealResult =
  | { ok: true; receipt: AppealReceipt }
  | { ok: false; error: 'not_found' | 'forbidden' | 'invalid_state' };

export type ConfirmResult =
  | { ok: true; proofId: string; xpAwarded: number; duplicate: boolean }
  | { ok: false; error: 'not_found' | 'self_confirm_forbidden' | 'not_housemate' | 'invalid_state' };

export type RecoveryDeps = {
  proofs: Map<string, ProofRecord>;
  jobs: JudgeJob[];
  grantOnce: (proof: ProofRecord, source: string, now: number) => number;
  areHousemates: (a: string, b: string) => Promise<boolean>;
  now: () => number;
  newId?: () => string;
};

/** In-memory recovery state (appeals + confirmation idempotency). */
export function createRecoveryState() {
  return {
    appealsByKey: new Map<string, AppealReceipt>(),
    appealsByProof: new Map<string, AppealReceipt>(),
    confirmsByKey: new Map<string, string>(),
  };
}

export type RecoveryState = ReturnType<typeof createRecoveryState>;

/** One-tap appeal on a rejected proof; enqueues a re-judge with skipOnDevice=true. */
export async function appealProof(
  deps: RecoveryDeps & { state: RecoveryState },
  playerId: string,
  idempotencyKey: string,
  proofId: string,
): Promise<AppealResult> {
  const k = `${playerId}\0${idempotencyKey}`;
  const hit = deps.state.appealsByKey.get(k);
  if (hit) return { ok: true, receipt: hit };

  const proof = deps.proofs.get(proofId);
  if (!proof) return { ok: false, error: 'not_found' };
  if (proof.playerId !== playerId) return { ok: false, error: 'forbidden' };
  if (proof.status !== 'rejected') return { ok: false, error: 'invalid_state' };

  const receipt: AppealReceipt = { appealId: (deps.newId ?? randomUUID)(), proofId };
  proof.status = 'appealed';
  deps.state.appealsByKey.set(k, receipt);
  deps.state.appealsByProof.set(proofId, receipt);
  deps.jobs.push({ id: (deps.newId ?? randomUUID)(), proofId, skipOnDevice: true, createdAt: deps.now() });
  return { ok: true, receipt };
}

/** One-tap housemate confirmation: allowed on awaiting_confirmation, appealed, or pending_verification (vendor outage). */
export async function confirmByHousemate(
  deps: RecoveryDeps & { state: RecoveryState },
  housemateId: string,
  idempotencyKey: string,
  proofId: string,
): Promise<ConfirmResult> {
  const k = `${housemateId}\0${idempotencyKey}`;
  if (deps.state.confirmsByKey.has(k)) return { ok: true, proofId, xpAwarded: 0, duplicate: true };

  const proof = deps.proofs.get(proofId);
  if (!proof) return { ok: false, error: 'not_found' };
  if (proof.playerId === housemateId) return { ok: false, error: 'self_confirm_forbidden' };
  if (!(await deps.areHousemates(proof.playerId, housemateId))) return { ok: false, error: 'not_housemate' };
  if (proof.status === 'approved') {
    deps.state.confirmsByKey.set(k, proofId);
    return { ok: true, proofId, xpAwarded: 0, duplicate: true };
  }
  if (proof.status === 'rejected') return { ok: false, error: 'invalid_state' };

  proof.status = 'approved';
  deps.state.confirmsByKey.set(k, proofId);
  const xpAwarded = deps.grantOnce(proof, `housemate:${housemateId}`, deps.now());
  return { ok: true, proofId, xpAwarded, duplicate: false };
}
