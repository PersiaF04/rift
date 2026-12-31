export const MODULE = 'proof';

// Public port of the proof module; other modules import only this file.
export type Port = Record<string, never>;

export { issueNonce, consumeNonce, pruneNonces, createMemoryNonceStore, NonceLimitError, DEFAULT_MAX_ACTIVE_NONCES } from './nonce.ts';
export type { NonceStore, NonceDeps, CappedInsert } from './nonce.ts';
export { nonceRoutes } from './nonce-routes.ts';
export type { NonceRouteDeps } from './nonce-routes.ts';
export { createFakeVerifier, attestationModeFromEnv, clientDataHash, checkAttestation } from './attestation.ts';
export type { AttestationVerifier, AttestationResult, AttestationMode, AttestationBinding } from './attestation.ts';
export { createMemoryRateLimiter } from './rate-limit.ts';
export type { RateLimiter, RateLimitResult } from './rate-limit.ts';
export { submitProof, createMemoryIntakeStore } from './submit.ts';
export { checkRedactionReceipt } from './redaction-receipt.ts';
export type { RedactionCheck } from './redaction-receipt.ts';
export { stripImageMetadata, hasImageMetadata } from './metadata.ts';
export { createPgProofIntake } from './pg-intake.ts';
export type { ProofIntakeStore, SubmitDeps, SubmitDevice, SubmitResult, SubmitError, OutboxRow } from './submit.ts';
export type { ProofNonce, Attestation, ProofReceipt, RedactionReceipt, ProofStatus, ProofSubmission, ProofRecord, JudgeJob, AppealReceipt } from './types.ts';
export { LINKED_SERVICE_PROVIDERS, MIN_RECALL_PROMPTS, PROOF_STRENGTH_FACTOR, strengthFactorFor, effectiveXpForKind, validateNonCameraSubmission } from './kinds.ts';
export type { NonCameraProofKind, LinkedServiceProvider, LinkedServiceProof, HousemateTapProof, SpokenRecallProof, NonCameraProofInput, NonCameraSubmission, NonCameraProofReceipt, ValidationResult } from './kinds.ts';
export { submitNonCameraProof, createMemoryProofIntakeStore } from './intake.ts';
export type { ProofIntakeRecord, InsertOutcome, NonCameraProofIntakeStore, IntakeDeps, IntakeResult } from './intake.ts';
export { appealUpdatedAt, canTransition, createMemoryAppealStore, raiseAppeal, queueAppeals, decideAppeal, explainAppeal } from './appeals.ts';
export type { AppealRoute, AppealStatus, AppealOutcome, AppealProof, AppealRecord, XpAward, QueueFilter, RaiseResult, DecideResult, AppealExplanation, AppealStore, AppealDeps } from './appeals.ts';
export { createPgAppealStore, APPEAL_DECIDE_ISOLATION } from './appeal-store-pg.ts';
export { appealRoutes } from './appeal-routes.ts';
export { UNTITLED_RIFT, appealListRoutes, toAppAppealItem } from './appeal-list-routes.ts';
export type { AppAppealItem, AppealListRouteDeps, ProofRiftTitles } from './appeal-list-routes.ts';
export { createPgProofRifts, proofRiftTitles } from './proof-rifts-pg.ts';
export { createPgProofLookup } from './proof-lookup-pg.ts';
export type { ProofLookup, AppealRouteDeps } from './appeal-routes.ts';
export { NO_REASON, toAppVerdict, verdictRoutes } from './verdict-routes.ts';
export type { AppVerdict, ProofVerdictRow, VerdictReader, VerdictRouteDeps } from './verdict-routes.ts';
export { createPgVerdictReader } from './verdict-reader-pg.ts';
