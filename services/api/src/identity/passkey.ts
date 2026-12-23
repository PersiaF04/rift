import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import type { IdentityVerifier, VerifyOutcome } from './port.ts';

export interface PasskeyVerifierConfig { rpId: string; origins: readonly string[] }
type Verified<T> = VerifyOutcome<T>;

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest();
const safeEq = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

const MIN_RSA_BITS = 2048;

function checkClientData(clientDataJSON: string, type: string, challenge: string, origins: Set<string>): Buffer | null {
  const clientData = Buffer.from(clientDataJSON, 'base64url');
  let cd: unknown;
  try { cd = JSON.parse(clientData.toString('utf8')); } catch { return null; }
  if (typeof cd !== 'object' || cd === null) return null;
  const { type: t, challenge: c, origin } = cd as Record<string, unknown>;
  if (t !== type || typeof c !== 'string' || typeof origin !== 'string') return null;
  if (!safeEq(Buffer.from(c), Buffer.from(challenge)) || !origins.has(origin)) return null;
  return clientData;
}

function checkAuthData(authenticatorData: string, rpId: string) {
  const authData = Buffer.from(authenticatorData, 'base64url');
  if (authData.length < 37 || !safeEq(authData.subarray(0, 32), sha256(Buffer.from(rpId)))) return null;
  const flags = authData.readUInt8(32);
  if ((flags & FLAG_UP) === 0 || (flags & FLAG_UV) === 0) return null;
  return { authData, signCount: authData.readUInt32BE(33) };
}

/** Parses and checks clientData and authenticatorData; a null result means a frame check failed. */
function checkFrame(clientDataJSON: string, authenticatorData: string, type: string, challenge: string, rpId: string, origins: Set<string>) {
  const clientData = checkClientData(clientDataJSON, type, challenge, origins);
  if (!clientData) return null;
  const auth = checkAuthData(authenticatorData, rpId);
  return auth ? { clientData, ...auth } : null;
}

/** Accepts only P-256 EC (ES256) or >=2048-bit RSA (RS256) SPKI public keys. */
function parseKey(pem: string): KeyObject | null {
  try {
    const k = createPublicKey(pem);
    if (k.asymmetricKeyType === 'rsa' && (k.asymmetricKeyDetails?.modulusLength ?? 0) >= MIN_RSA_BITS) return k;
    if (k.asymmetricKeyType === 'ec' && k.asymmetricKeyDetails?.namedCurve === 'prime256v1') return k;
    return null;
  } catch { return null; }
}

/**
 * WebAuthn verifier on node:crypto. The contract-0.1.0 register payload carries no attestation
 * object, so registration is "none"-style self-registration: the client-supplied publicKey is trusted.
 * Challenge expiry, kind and single use are enforced by ChallengeStore.consume; the sign-count
 * rule is enforced by CredentialStore.advanceSignCount.
 */
export function createPasskeyVerifier(cfg: PasskeyVerifierConfig): Pick<IdentityVerifier, 'verifyPasskeyRegister' | 'verifyPasskeyAssert'> {
  const origins = new Set(cfg.origins);
  return {
    async verifyPasskeyRegister(req, ch): Promise<Verified<{ credentialId: string; publicKey: string; signCount: number }>> {
      if (ch.rpId !== cfg.rpId) return { ok: false, code: 'invalid_challenge' };
      const f = checkFrame(req.clientDataJSON, req.authenticatorData, 'webauthn.create', ch.challenge, cfg.rpId, origins);
      if (!f) return { ok: false, code: 'invalid_challenge' };
      if (!req.credentialId || !parseKey(req.publicKey)) return { ok: false, code: 'invalid_credential' };
      return { ok: true, value: { credentialId: req.credentialId, publicKey: req.publicKey, signCount: f.signCount } };
    },
    async verifyPasskeyAssert(req, ch, storedPublicKey): Promise<Verified<{ credentialId: string; signCount: number }>> {
      if (ch.rpId !== cfg.rpId) return { ok: false, code: 'invalid_challenge' };
      const f = checkFrame(req.clientDataJSON, req.authenticatorData, 'webauthn.get', ch.challenge, cfg.rpId, origins);
      if (!f) return { ok: false, code: 'invalid_challenge' };
      const key = parseKey(storedPublicKey);
      if (!key) return { ok: false, code: 'invalid_credential' };
      try {
        const opts = key.asymmetricKeyType === 'ec' ? { key, dsaEncoding: 'der' as const } : key;
        const ok = verify('sha256', Buffer.concat([f.authData, sha256(f.clientData)]), opts, Buffer.from(req.signature, 'base64url'));
        return ok ? { ok: true, value: { credentialId: req.credentialId, signCount: f.signCount } } : { ok: false, code: 'invalid_credential' };
      } catch { return { ok: false, code: 'invalid_credential' }; }
    },
  };
}
