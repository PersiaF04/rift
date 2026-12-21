import type { ProofKind, TaskType } from './types.ts';

// TUNABLE PLACEHOLDERS: balance review owns these numbers.
export const PROOF_CONFIG = {
  confident: 0.8, // on-device score at or above this is confident
  failing: 0.3, // below this the on-device check failed
  fullMultiplier: 1,
  confirmedMultiplier: 0.6, // housemate-confirmation tier
  linkedServiceMultiplier: 0.9,
  recallMultiplier: 0.7,
} as const;

export type Verdict = 'approved' | 'pending' | 'needs_confirmation' | 'rejected';
export type ModelVerdict = 'approve' | 'reject' | 'error';
export type Attestation = 'valid' | 'invalid' | 'unavailable';
export type VerificationGate = { passed(taskType: TaskType): boolean };

export type ProofInput = {
  onDevice: number; // 0..1
  model?: ModelVerdict; // absent: the model was not consulted
  witness?: boolean; // a housemate confirmed
  attestation: Attestation;
  kind: ProofKind;
  taskType: TaskType;
  gate: VerificationGate; // injected; the real gate does not exist yet
};
export type ProofResult = { verdict: Verdict; multiplier: number; reasons: string[] };

const result = (verdict: Verdict, multiplier: number, ...reasons: string[]): ProofResult => ({ verdict, multiplier, reasons });

/** The confirmation tier: a housemate witness settles it, otherwise it waits for one. */
function confirmation(witness: boolean | undefined, why: string): ProofResult {
  return witness
    ? result('approved', PROOF_CONFIG.confirmedMultiplier, why, 'housemate_confirmed')
    : result('needs_confirmation', PROOF_CONFIG.confirmedMultiplier, why);
}

function scoreCamera(p: ProofInput): ProofResult {
  if (p.model === 'error') return result('pending', 0, 'model_unavailable');
  if (!p.gate.passed(p.taskType)) return confirmation(p.witness, 'gate_not_passed');
  if (p.model === 'reject') {
    return p.onDevice < PROOF_CONFIG.failing && !p.witness
      ? result('rejected', 0, 'model_rejected', 'on_device_failed')
      : confirmation(p.witness, 'model_rejected');
  }
  if (p.onDevice < PROOF_CONFIG.confident && p.model !== 'approve') return confirmation(p.witness, 'on_device_unsure');
  return result('approved', PROOF_CONFIG.fullMultiplier, 'camera_verified');
}

const scoreByKind: Record<ProofKind, (p: ProofInput) => ProofResult> = {
  linked_service: () => result('approved', PROOF_CONFIG.linkedServiceMultiplier, 'linked_service'),
  recall: () => result('approved', PROOF_CONFIG.recallMultiplier, 'recall'),
  housemate: (p) => confirmation(p.witness, 'housemate_proof'),
  camera: scoreCamera,
};

/** Only an explicit, corroborated model rejection rejects; missing or failed signals never do (SRE 22). */
export function scoreProof(p: ProofInput): ProofResult {
  if (p.attestation === 'unavailable') return result('pending', 0, 'attestation_unavailable');
  if (p.attestation === 'invalid') return confirmation(p.witness, 'attestation_invalid');
  return scoreByKind[p.kind](p);
}

/** XP actually paid: only approved verdicts pay, rounded down via integer percent to avoid float loss. */
export const payXp = (base: number, r: ProofResult): number =>
  r.verdict === 'approved' ? Math.max(0, Math.floor((base * Math.round(r.multiplier * 100)) / 100)) : 0;
