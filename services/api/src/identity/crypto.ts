import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import type { OAuthProvider } from '../../../../packages/contracts/src/index.ts';
import type { IdentityVerifier, VerifiedOAuthIdentity, VerifyOutcome } from './port.ts';

export type KeyResolver = (provider: OAuthProvider, kid: string) => Promise<KeyObject | string | null>;

export interface LiveVerifierConfig {
  allowedOrigins: readonly string[];
  audiences: Record<OAuthProvider, readonly string[]>;
  resolveKey: KeyResolver;
  resolveKeyTimeoutMs?: number;
  now: () => number;
}

const ISSUERS: Record<OAuthProvider, readonly string[]> = { apple: ['https://appleid.apple.com'], google: ['https://accounts.google.com', 'accounts.google.com'] };
const safeEq = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
const sha256 = (buf: Buffer | string) => createHash('sha256').update(buf).digest();
const b64uJson = (s: string): Record<string, unknown> | null => {
  try { const v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8')); return typeof v === 'object' && v !== null && !Array.isArray(v) ? v : null; }
  catch { return null; }
};

// Challenge expiry and kind are enforced by ChallengeStore.consume before calling this verifier.
function checkPasskeyFrame(clientDataJSON: string, authenticatorData: string, expectedType: string, challenge: string, rpId: string, origins: Set<string>) {
  const cdBuf = Buffer.from(clientDataJSON, 'base64url');
  const cd = b64uJson(clientDataJSON);
  if (!cd || cd.type !== expectedType || typeof cd.challenge !== 'string' || typeof cd.origin !== 'string') return null;
  if (!safeEq(Buffer.from(cd.challenge), Buffer.from(challenge)) || !origins.has(cd.origin)) return null;
  const authBuf = Buffer.from(authenticatorData, 'base64url');
  if (authBuf.length < 37) return null;
  if (!safeEq(authBuf.subarray(0, 32), sha256(rpId)) || (authBuf.readUInt8(32) & 0x01) === 0) return null;
  return { cdBuf, authBuf, signCount: authBuf.readUInt32BE(33) };
}

/** A compact JWS has exactly three dot-separated parts. */
function jwsParts(token: string): [string, string, string] | null {
  const parts = token.split('.');
  return parts.length === 3 ? (parts as [string, string, string]) : null;
}

function parseJwt(token: string) {
  const parts = jwsParts(token);
  if (!parts) return null;
  const [h, p, s] = parts;
  const hdr = b64uJson(h);
  const claims = b64uJson(p);
  if (!hdr || !claims || (hdr.alg !== 'RS256' && hdr.alg !== 'ES256') || typeof hdr.kid !== 'string' || !hdr.kid) return null;
  return { h, p, s, alg: hdr.alg as 'RS256' | 'ES256', kid: hdr.kid, claims };
}

function verifyJwtSig(h: string, p: string, s: string, alg: 'RS256' | 'ES256', key: KeyObject | string): boolean {
  try {
    const keyObj = typeof key === 'string' ? createPublicKey(key) : key;
    if (keyObj.asymmetricKeyType !== (alg === 'RS256' ? 'rsa' : 'ec')) return false;
    const k = alg === 'ES256' ? { key: keyObj, dsaEncoding: 'ieee-p1363' as const } : keyObj;
    return verify('sha256', Buffer.from(`${h}.${p}`), k, Buffer.from(s, 'base64url'));
  } catch { return false; }
}

const jwtTimesValid = (c: Record<string, unknown>, now: number) =>
  typeof c.exp === 'number' && c.exp * 1000 > now && (c.nbf === undefined || (typeof c.nbf === 'number' && c.nbf * 1000 <= now));
const isEmailVerified = (v: unknown) => v === true || v === 'true';
function checkJwtClaims(provider: OAuthProvider, claims: Record<string, unknown>, nonce: string, auds: Set<string>, now: number): VerifyOutcome<VerifiedOAuthIdentity> {
  if (typeof claims.iss !== 'string' || !ISSUERS[provider].includes(claims.iss)) return { ok: false, code: 'invalid_token' };
  if (typeof claims.aud !== 'string' || !auds.has(claims.aud)) return { ok: false, code: 'audience_mismatch' };
  if (typeof claims.sub !== 'string' || !claims.sub || !jwtTimesValid(claims, now)) return { ok: false, code: 'invalid_token' };
  if (typeof claims.nonce !== 'string' || !safeEq(Buffer.from(claims.nonce), Buffer.from(nonce))) return { ok: false, code: 'nonce_mismatch' };
  return { ok: true, value: { provider, subject: claims.sub, emailVerified: isEmailVerified(claims.email_verified) } };
}

async function resolveWithTimeout(fn: KeyResolver, provider: OAuthProvider, kid: string, ms: number): Promise<KeyObject | string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([fn(provider, kid), new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), ms); })]); }
  finally { if (timer) clearTimeout(timer); }
}

export function createLiveIdentityVerifier(cfg: LiveVerifierConfig): IdentityVerifier {
  const origins = new Set(cfg.allowedOrigins);
  const timeoutMs = cfg.resolveKeyTimeoutMs ?? 5_000;
  const audSets: Record<OAuthProvider, Set<string>> = { apple: new Set(cfg.audiences.apple), google: new Set(cfg.audiences.google) };
  return {
    // Self-registration with "none" attestation: trusts client-supplied ES256/RS256 publicKey.
    async verifyPasskeyRegister(req, ch) {
      const f = checkPasskeyFrame(req.clientDataJSON, req.authenticatorData, 'webauthn.create', ch.challenge, ch.rpId, origins);
      if (!f) return { ok: false, code: 'invalid_challenge' };
      try {
        const k = createPublicKey(req.publicKey);
        if (k.asymmetricKeyType !== 'ec' && k.asymmetricKeyType !== 'rsa') return { ok: false, code: 'invalid_credential' };
      } catch { return { ok: false, code: 'invalid_credential' }; }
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
      const jwt = parseJwt(req.idToken);
      if (!jwt) return { ok: false, code: 'invalid_token' };
      let key: KeyObject | string | null;
      try { key = await resolveWithTimeout(cfg.resolveKey, req.provider, jwt.kid, timeoutMs); } catch { return { ok: false, code: 'provider_unavailable' }; }
      if (!key || !verifyJwtSig(jwt.h, jwt.p, jwt.s, jwt.alg, key)) return { ok: false, code: 'invalid_token' };
      return checkJwtClaims(req.provider, jwt.claims, req.nonce, audSets[req.provider], cfg.now());
    },
  };
}
