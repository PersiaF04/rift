import type { ApiResult, Attestation, IdempotencyKey, ProofNonce, ProofReceipt } from '../api/types.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import { isRedacted, redactionReceipt, type Frame } from './redact.ts';

// Before/after bound to a server nonce and attestation; `placeholderAttest` (until App Attest / Play Integrity) is untrusted.
export type Attest = (nonce: string, riftId: string) => Promise<Attestation>;
export type Proof = { riftId: string; nonce: string; before: Frame; after: Frame; attestation: Attestation };
type Input = { riftId: string; nonce: ProofNonce; before: Frame | null; after: Frame | null; now: Date; attest?: Attest };

export const placeholderAttest: Attest = async (nonce) => ({ kind: 'placeholder', nonce, token: null });

export async function sealProof({ riftId, nonce, before, after, now, attest = placeholderAttest }: Input): Promise<Proof | null> {
  if (!before || !after || !isRedacted(before) || !isRedacted(after)) return null;
  if (Date.parse(nonce.expiresAt) <= now.getTime() || Date.parse(after.capturedAt) < Date.parse(before.capturedAt)) return null;
  const attestation = await attest(nonce.value, riftId);
  if (attestation.nonce !== nonce.value) return null;
  return { riftId, nonce: nonce.value, before, after, attestation };
}

// The only way a camera proof reaches the provider; an unredacted frame stays on the phone.
export async function submitProof(provider: RiftProvider, proof: Proof, key: IdempotencyKey): Promise<ApiResult<ProofReceipt>> {
  const redaction = redactionReceipt(proof.before, proof.after);
  if (!redaction) return { ok: false, error: { kind: 'invalid', message: 'Unredacted frame' } };
  const { riftId, nonce, before, after, attestation } = proof;
  return provider.submitProof({ riftId, kind: 'camera', beforeRef: before.id, afterRef: after.id, nonce, attestation, redaction }, key);
}
