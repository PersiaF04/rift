import type { AuthErrorCode } from '../../../../packages/contracts/src/index.ts';
import type { IdentityVerifier } from './port.ts';

export interface ReplayFixtures {
  passkey?: Record<string, { publicKey: string; signCount: number }>;
  apple?: Record<string, { subject: string; nonce: string; emailVerified?: boolean }>;
  google?: Record<string, { subject: string; nonce: string; emailVerified?: boolean }>;
}

const toMap = <T>(rec?: Record<string, T>) => new Map<string, T>(rec ? Object.entries(rec) : []);

/** Fake verifier for unit tests: succeeds when challenge matches, or fails with `fail`. */
export function createFakeIdentityVerifier(opts: { fail?: AuthErrorCode } = {}): IdentityVerifier {
  return {
    async verifyPasskeyRegister(req, ch) {
      if (opts.fail) return { ok: false, code: opts.fail };
      return req.challenge === ch.challenge ? { ok: true, value: { credentialId: req.credentialId, publicKey: req.publicKey, signCount: 0 } } : { ok: false, code: 'invalid_challenge' };
    },
    async verifyPasskeyAssert(req, ch) {
      if (opts.fail) return { ok: false, code: opts.fail };
      return req.challenge === ch.challenge ? { ok: true, value: { credentialId: req.credentialId, signCount: 1 } } : { ok: false, code: 'invalid_challenge' };
    },
    async verifyOAuthToken(req) {
      return opts.fail ? { ok: false, code: opts.fail } : { ok: true, value: { provider: req.provider, subject: `fake_${req.idToken}`, emailVerified: true } };
    },
  };
}

/** Offline replay verifier: resolves recorded passkey, Apple and Google tokens with zero network I/O. */
export function createReplayIdentityVerifier(fixtures: ReplayFixtures): IdentityVerifier {
  const passkeys = toMap(fixtures.passkey);
  const counts = new Map<string, number>();
  const oauth = { apple: toMap(fixtures.apple), google: toMap(fixtures.google) };
  return {
    async verifyPasskeyRegister(req, ch) {
      if (req.challenge !== ch.challenge) return { ok: false, code: 'invalid_challenge' };
      const rec = passkeys.get(req.credentialId);
      if (!rec || rec.publicKey !== req.publicKey) return { ok: false, code: 'invalid_credential' };
      counts.set(req.credentialId, rec.signCount);
      return { ok: true, value: { credentialId: req.credentialId, publicKey: rec.publicKey, signCount: rec.signCount } };
    },
    async verifyPasskeyAssert(req, ch, storedPublicKey) {
      if (req.challenge !== ch.challenge) return { ok: false, code: 'invalid_challenge' };
      const rec = passkeys.get(req.credentialId);
      if (!rec || rec.publicKey !== storedPublicKey) return { ok: false, code: 'invalid_credential' };
      const next = (counts.get(req.credentialId) ?? rec.signCount) + 1;
      counts.set(req.credentialId, next);
      return { ok: true, value: { credentialId: req.credentialId, signCount: next } };
    },
    async verifyOAuthToken(req) {
      const rec = oauth[req.provider].get(req.idToken);
      if (!rec) return { ok: false, code: 'invalid_token' };
      return rec.nonce === req.nonce ? { ok: true, value: { provider: req.provider, subject: rec.subject, emailVerified: rec.emailVerified ?? true } } : { ok: false, code: 'nonce_mismatch' };
    },
  };
}
