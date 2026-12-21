import type { Effort, TaskType } from '@rift/rules';

// Local mirror of the proof wire types in apps/mobile/src/api/types.ts.
// Re-export from packages/contracts once it lands on main.
export type ProofNonce = { value: string; expiresAt: string };
export type Attestation = { kind: 'placeholder' | 'app_attest' | 'play_integrity'; nonce: string; token: string | null };
export type ProofReceipt = { proofId: string; status: 'pending_verification' };
export type ProofStatus = 'pending_verification' | 'awaiting_confirmation' | 'approved' | 'rejected' | 'appealed';
export type AppealReceipt = { appealId: string; proofId: string };

export type ProofSubmission = {
  riftId: string; taskType: TaskType; effort: Effort; nonce: string; attestation: Attestation;
  beforeRef?: string; afterRef?: string; onDeviceScore?: number;
};

export type ProofRecord = Omit<ProofSubmission, 'nonce' | 'attestation'> & {
  id: string; playerId: string; idempotencyKey: string; status: ProofStatus; createdAt: number;
};

export type JudgeJob = { id: string; proofId: string; skipOnDevice: boolean; createdAt: number };
