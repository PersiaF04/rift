export const MODULE = 'proof';

// Public port of the proof module; other modules import only this file.
export interface Port {}

export { issueNonce, consumeNonce, createMemoryNonceStore } from './nonce.ts';
export type { NonceStore, NonceDeps } from './nonce.ts';
export { createFakeVerifier } from './attestation.ts';
export type { AttestationVerifier, AttestationResult } from './attestation.ts';
export type { ProofNonce, Attestation, ProofReceipt, AppealReceipt } from './types.ts';
export { canTransition, createMemoryAppealStore, raiseAppeal, queueAppeals, decideAppeal, explainAppeal } from './appeals.ts';
export type { AppealRoute, AppealStatus, AppealOutcome, AppealProof, AppealRecord, XpAward, QueueFilter, RaiseResult, DecideResult, AppealExplanation, AppealStore, AppealDeps } from './appeals.ts';
