export const MODULE = 'proof';

// Public port of the proof module; other modules import only this file.
export interface Port {}

export { issueNonce, consumeNonce, createMemoryNonceStore } from './nonce.ts';
export type { NonceStore, NonceDeps } from './nonce.ts';
export { createFakeVerifier } from './attestation.ts';
export type { AttestationVerifier, AttestationResult } from './attestation.ts';
export { LINKED_SERVICE_PROVIDERS, MIN_RECALL_PROMPTS, PROOF_STRENGTH_FACTOR, strengthFactorFor, effectiveXpForKind, validateNonCameraSubmission } from './kinds.ts';
export type { NonCameraProofKind, LinkedServiceProvider, LinkedServiceProof, HousemateTapProof, SpokenRecallProof, NonCameraProofInput, NonCameraSubmission, NonCameraProofReceipt, ValidationResult } from './kinds.ts';
export { submitNonCameraProof, createMemoryProofIntakeStore } from './intake.ts';
export type { ProofIntakeRecord, InsertOutcome, ProofIntakeStore, IntakeDeps, IntakeResult } from './intake.ts';
export type { ProofNonce, Attestation, ProofReceipt, AppealReceipt } from './types.ts';
export { canTransition, createMemoryAppealStore, raiseAppeal, queueAppeals, decideAppeal, explainAppeal } from './appeals.ts';
export type { AppealRoute, AppealStatus, AppealOutcome, AppealProof, AppealRecord, XpAward, QueueFilter, RaiseResult, DecideResult, AppealExplanation, AppealStore, AppealDeps } from './appeals.ts';
