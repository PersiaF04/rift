import type { Attestation } from './types.ts';

export type AttestationResult = { ok: true } | { ok: false; reason: string };

/** Port: App Attest / Play Integrity verification. Real vendors are out of scope; tests use the fake. */
export interface AttestationVerifier {
  verify(attestation: Attestation, expectedNonce: string): Promise<AttestationResult>;
}

/** Fake verifier: accepts when the nonce matches, or always fails with `reason`. */
export function createFakeVerifier(opts: { reason?: string } = {}): AttestationVerifier {
  return {
    async verify(attestation, expectedNonce) {
      if (opts.reason) return { ok: false, reason: opts.reason };
      if (attestation.nonce !== expectedNonce) return { ok: false, reason: 'nonce_mismatch' };
      return { ok: true };
    },
  };
}
