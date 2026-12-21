// Local mirror of the proof wire types in apps/mobile/src/api/types.ts.
// Re-export from packages/contracts once it lands on main.
export type ProofNonce = { value: string; expiresAt: string };
export type Attestation = { kind: 'placeholder' | 'app_attest' | 'play_integrity'; nonce: string; token: string | null };
export type ProofReceipt = { proofId: string; status: 'pending_verification' };
export type AppealReceipt = { appealId: string; proofId: string };
