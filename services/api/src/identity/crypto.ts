import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import type { OAuthProvider } from '../../../../packages/contracts/src/index.ts';
import type { IdentityVerifier } from './port.ts';

export type KeyResolver = (provider: OAuthProvider, kid: string) => Promise<KeyObject | string | null>;

export interface LiveVerifierConfig {
  allowedOrigins: readonly string[];
  audiences: Record<OAuthProvider, readonly string[]>;
  resolveKey: KeyResolver;
  now: () => number;
}

const ISSUERS: Record<OAuthProvider, readonly string[]> = {
  apple: ['https://appleid.apple.com'],
  google: ['https://accounts.google.com', 'accounts.google.com'],
};

const safeEq = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
const sha256 = (buf: Buffer | string) => createHash('sha256').update(buf).digest();
const b64uJson = (s: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? v : null;
  } catch { return null; }
};

function checkPasskeyFrame(clientDataJSON: string, authenticatorData: string, expectedType: string, challenge: string, rpId: string, origins: Set<string>) {
  const cdBuf = Buffer.from(clientDataJSON, 'base64url');
  const cd = b64uJson(clientDataJSON);
  if (!cd || cd.type !== expectedType || typeof cd.challenge !== 'string' || typeof cd.origin !== 'string') return null;
  if (!safeEq(Buffer.from(cd.challenge), Buffer.from(challenge)) || !origins.has(cd.origin)) return null;
  const authBuf = Buffer.from(authenticatorData, 'base64url');
  if (authBuf.length < 37) return null;
  if (!safeEq(authBuf.subarray(0, 32), sha256(rpId)) || (authBuf[32] & 0x01) === 0) return null;
  return { cdBuf, authBuf, signCount: authBuf.readUInt32BE(33) };
}

export function createLiveIdentityVerifier(cfg: LiveVerifierConfig): IdentityVerifier {
  const origins = new Set(cfg.allowedOrigins);
  const audSets: Record<OAuthProvider, Set<string>> = {
    apple: new Set(cfg.audiences.apple),
    google: new Set(cfg.audiences.google),
  };
  return {
    async verifyPasskeyRegister(req, ch) {
      const f = checkPasskeyFrame(req.clientDataJSON, req.authenticatorData, 'webauthn.create', ch.challenge, ch.rpId, origins);
      if (!f) return { ok: false, code: 'invalid_challenge' };
      try { createPublicKey(req.publicKey); } catch { return { ok: false, code: 'invalid_credential' }; }
      return { ok: true, value: { credentialId: req.credentialId, publicKey: req.publicKey, signCount: f.signCount } };
    },
    async verifyPasskeyAssert(req, ch, storedPublicKey) {
      const f = checkPasskeyFrame(req.clientDataJSON, req.authenticatorData, 'webauthn.get', ch.challenge, ch.rpId, origins);
      if (!f) return { ok: false, code: 'invalid_challenge' };
      try {
        const ok = verify('sha256', Buffer.concat([f.authBuf, sha256(f.cdBuf)]), createPublicKey(storedPublicKey), Buffer.from(req.signature, 'base64url'));
        return ok ? { ok: true, value: { credentialId: req.credentialId, signCount: f.signCount } } : { ok: false, code: 'invalid_credential' };
      } catch { return { ok: false, code: 'invalid_credential' }; }
    },
    async verifyOAuthToken(req) {
      const parts = req.idToken.split('.');
      if (parts.length !== 3) return { ok: false, code: 'invalid_token' };
      const [h, p, s] = parts;
      const hdr = b64uJson(h);
      const claims = b64uJson(p);
      if (!hdr || !claims || (hdr.alg !== 'RS256' && hdr.alg !== 'ES256') || typeof hdr.kid !== 'string' || !hdr.kid) return { ok: false, code: 'invalid_token' };
      let key: KeyObject | string | null;
      try { key = await cfg.resolveKey(req.provider, hdr.kid); } catch { return { ok: false, code: 'provider_unavailable' }; }
      if (!key) return { ok: false, code: 'invalid_token' };
      const sigOk = (() => {
        try {
          const keyObj = typeof key === 'string' ? createPublicKey(key) : key;
          return verify('sha256', Buffer.from(`${h}.${p}`), hdr.alg === 'ES256' ? { key: keyObj, dsaEncoding: 'ieee-p1363' } : keyObj, Buffer.from(s, 'base64url'));
        } catch { return false; }
      })();
      if (!sigOk) return { ok: false, code: 'invalid_token' };
      const now = cfg.now();
      if (typeof claims.iss !== 'string' || !ISSUERS[req.provider].includes(claims.iss)) return { ok: false, code: 'invalid_token' };
      if (typeof claims.aud !== 'string' || !audSets[req.provider].has(claims.aud)) return { ok: false, code: 'audience_mismatch' };
      if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.exp !== 'number' || claims.exp * 1000 <= now) return { ok: false, code: 'invalid_token' };
      if (claims.nbf !== undefined && (typeof claims.nbf !== 'number' || claims.nbf * 1000 > now)) return { ok: false, code: 'invalid_token' };
      if (typeof claims.nonce !== 'string' || !safeEq(Buffer.from(claims.nonce), Buffer.from(req.nonce))) return { ok: false, code: 'nonce_mismatch' };
      return { ok: true, value: { provider: req.provider, subject: claims.sub, emailVerified: claims.email_verified === true || claims.email_verified === 'true' } };
    },
  };
}
