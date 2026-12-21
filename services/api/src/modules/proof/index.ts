export const MODULE = 'proof';

// Public port of the proof module; other modules import only this file.
export interface Port {}

export { issueNonce, consumeNonce, createMemoryNonceStore } from './nonce.ts';
export type { NonceStore, NonceDeps } from './nonce.ts';
export { createFakeVerifier } from './attestation.ts';
export type { AttestationVerifier, AttestationResult } from './attestation.ts';
export { createMemoryRateLimiter } from './rate-limit.ts';
export type { RateLimiter, RateLimitResult } from './rate-limit.ts';
export { submitProof, createMemoryIntakeStore } from './submit.ts';
export type { ProofIntakeStore, SubmitDeps, SubmitResult, SubmitError, OutboxRow } from './submit.ts';
export { recordVerdict, createMemoryAwardStore, toWireVerdict } from './award.ts';
export type { AwardStore, AwardDeps, VerdictInput, AwardRecord, LedgerRow, RecordVerdictResult, WireVerdict } from './award.ts';
export { appealProof, confirmByHousemate, createRecoveryState } from './appeal.ts';
export type { AppealReceipt, AppealResult, ConfirmResult, RecoveryDeps, RecoveryState } from './appeal.ts';
export type { ProofNonce, Attestation, ProofReceipt, ProofStatus, ProofSubmission, ProofRecord, JudgeJob } from './types.ts';
