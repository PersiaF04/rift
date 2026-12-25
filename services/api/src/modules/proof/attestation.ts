import { createHash } from 'node:crypto';
import type { Attestation } from './types.ts';

export type AttestationResult = { ok: true } | { ok: false; reason: string };

/**
 * Port: App Attest / Play Integrity verification. Real vendors are out of scope; tests use the fake.
 * A real verifier MUST check that the token signs `expectedClientDataHash` (App Attest clientDataHash,
 * Play Integrity requestHash), so a valid token cannot be replayed over different frames.
 */
export interface AttestationVerifier {
  verify(attestation: Attestation, expectedNonce: string, expectedClientDataHash?: string): Promise<AttestationResult>;
}

/** Fake verifier: accepts when the nonce (and hash, if given) match, or always fails with `reason`. */
export function createFakeVerifier(opts: { reason?: string } = {}): AttestationVerifier {
  return {
    async verify(attestation, expectedNonce, expectedClientDataHash) {
      if (opts.reason) return { ok: false, reason: opts.reason };
      if (attestation.nonce !== expectedNonce) return { ok: false, reason: 'nonce_mismatch' };
      if (expectedClientDataHash !== undefined && attestation.clientDataHash !== expectedClientDataHash) {
        return { ok: false, reason: 'payload_hash_mismatch' };
      }
      return { ok: true };
    },
  };
}

/** `replay` (offline fixtures and tests) is the only mode that accepts `placeholder` attestations. */
export type AttestationMode = 'production' | 'replay';

/** Fails closed: replay needs an explicit opt-in and is never honoured when NODE_ENV is production. */
export function attestationModeFromEnv(env: Record<string, string | undefined>): AttestationMode {
  return env.RIFT_ATTESTATION_MODE === 'replay' && env.NODE_ENV !== 'production' ? 'replay' : 'production';
}

/** What the device attests to: the server nonce, the Rift, and both redacted frames' SHA-256. */
export type AttestationBinding = { nonce: string; riftId: string; beforeSha256?: string | undefined; afterSha256?: string | undefined };

const SHA256_HEX = /^[0-9a-f]{64}$/;

/** Canonical clientDataHash: SHA-256 (hex) of a versioned, length-prefixed encoding, so fields cannot be shifted. */
/** A binding with both frame hashes present, which is the only kind that can be hashed. */
export type CompleteBinding = { [K in keyof AttestationBinding]-?: NonNullable<AttestationBinding[K]> };

export function clientDataHash(b: CompleteBinding): string {
  const parts = ['rift-proof-v1', b.nonce, b.riftId, b.beforeSha256, b.afterSha256];
  return createHash('sha256').update(parts.map((p) => `${p.length}:${p}`).join('|')).digest('hex');
}

const hasBindingHashes = (b: AttestationBinding, a: Attestation): boolean =>
  b.beforeSha256 !== undefined || b.afterSha256 !== undefined || a.clientDataHash !== undefined;

/** The expected clientDataHash, or null when a frame hash is absent or not lowercase hex SHA-256. */
function expectedHash({ nonce, riftId, beforeSha256, afterSha256 }: AttestationBinding): string | null {
  if (!beforeSha256 || !afterSha256 || !SHA256_HEX.test(beforeSha256) || !SHA256_HEX.test(afterSha256)) return null;
  return clientDataHash({ nonce, riftId, beforeSha256, afterSha256 });
}

/** Intake gate: mode policy, then payload-hash binding, then the vendor verifier. */
export async function checkAttestation(
  deps: { verifier: AttestationVerifier; mode: AttestationMode },
  attestation: Attestation, binding: AttestationBinding,
): Promise<AttestationResult> {
  const replay = deps.mode === 'replay';
  if (attestation.kind === 'placeholder' && !replay) return { ok: false, reason: 'placeholder_not_allowed' };
  if (replay && !hasBindingHashes(binding, attestation)) return deps.verifier.verify(attestation, binding.nonce);
  const expected = expectedHash(binding);
  if (expected === null) return { ok: false, reason: 'payload_hash_missing' };
  if (attestation.clientDataHash !== expected) return { ok: false, reason: 'payload_hash_mismatch' };
  return deps.verifier.verify(attestation, binding.nonce, expected);
}
