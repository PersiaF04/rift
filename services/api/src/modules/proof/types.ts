import type { Effort, TaskType } from '@rift/rules';

// Local mirror of the proof wire types in apps/mobile/src/api/types.ts.
// Re-export from packages/contracts once it lands on main.
export type ProofNonce = { value: string; expiresAt: string };
export type Attestation = {
  kind: 'placeholder' | 'app_attest' | 'play_integrity'; nonce: string; token: string | null;
  /** Hex SHA-256 the device signed; see `clientDataHash` in attestation.ts. */
  clientDataHash?: string;
};
/** The phone's statement that redaction passed on these frames; intake rejects a proof without one. */
export type RedactionReceipt = { verdict: 'passed'; regionCount: number; beforeSha256?: string; afterSha256?: string };
export type ProofReceipt = { proofId: string; status: 'pending_verification' };
export type ProofStatus = 'pending_verification' | 'awaiting_confirmation' | 'approved' | 'rejected' | 'appealed';
export type AppealReceipt = { appealId: string; proofId: string };

export type ProofSubmission = {
  riftId: string; taskType: TaskType; effort: Effort; nonce: string; attestation: Attestation;
  beforeRef?: string; afterRef?: string; onDeviceScore?: number;
  /** Lowercase hex SHA-256 of each redacted frame, bound into the attestation. */
  beforeSha256?: string; afterSha256?: string;
  redaction?: RedactionReceipt;
};

export type ProofRecord = Omit<ProofSubmission, 'nonce' | 'attestation' | 'redaction'> & {
  id: string; playerId: string; idempotencyKey: string; status: ProofStatus; createdAt: number;
};

export type JudgeJob = { id: string; proofId: string; skipOnDevice: boolean; createdAt: number };
