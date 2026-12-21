export const MODULE = 'proof';

// Public port of the proof module; other modules import only this file.
export type Port = Record<string, never>;

export { issueNonce, consumeNonce, createMemoryNonceStore } from './nonce.ts';
export type { NonceStore, NonceDeps } from './nonce.ts';
export { createFakeVerifier } from './attestation.ts';
export type { AttestationVerifier, AttestationResult } from './attestation.ts';
export type { ProofNonce, Attestation, ProofReceipt } from './types.ts';
