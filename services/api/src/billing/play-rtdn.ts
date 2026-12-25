import { createPublicKey, verify } from 'node:crypto';

/** One entry of Google's OIDC JWKS (https://www.googleapis.com/oauth2/v3/certs). */
export type GoogleJwk = { kid?: string; kty?: string; n?: string; e?: string; alg?: string; use?: string };

/**
 * Verifies a Google Play Real-Time Developer Notification delivered by Pub/Sub push before reading it:
 * the `Authorization: Bearer` OIDC token must be RS256-signed by one of Google's keys (`jwks`, fetched and
 * cached by the caller outside any transaction), issued by Google for our push `audience`, unexpired, and
 * minted for our push service account. The caller dedupes on the returned `messageId` (replays inside the
 * token lifetime) in the same transaction as the entitlement change.
 */
export type PlayRtdnFailure = 'invalid_token' | 'expired_token' | 'wrong_audience' | 'wrong_sender' | 'invalid_payload' | 'wrong_package';
export type PlayRtdnResult =
  | { ok: true; messageId: string; notification: Record<string, unknown> }
  | { ok: false; reason: PlayRtdnFailure };
export type PlayRtdnOptions = {
  jwks: readonly GoogleJwk[]; audience: string; serviceAccountEmail: string;
  packageName: string; nowSec: number; skewSec?: number;
};

const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const fail = (reason: PlayRtdnFailure): PlayRtdnResult => ({ ok: false, reason });

function json(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}
const fromB64 = (s: unknown, enc: 'base64' | 'base64url') => (typeof s === 'string' ? Buffer.from(s, enc).toString('utf8') : '');

function verifiedClaims(auth: string | undefined, jwks: PlayRtdnOptions['jwks']): Record<string, unknown> | null {
  const m = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(auth ?? '');
  if (!m) return null;
  const [, h, p, s] = m as unknown as [string, string, string, string];
  const header = json(fromB64(h, 'base64url'));
  const jwk = header?.alg === 'RS256' ? jwks.find((k) => k.kid === header.kid && k.kty === 'RSA') : undefined;
  if (!jwk?.n || !jwk.e) return null;
  try {
    const key = createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' });
    return verify('sha256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url')) ? json(fromB64(p, 'base64url')) : null;
  } catch { return null; }
}

function claimFailure(c: Record<string, unknown>, o: PlayRtdnOptions): PlayRtdnFailure | null {
  const skew = o.skewSec ?? 60;
  if (!ISSUERS.has(String(c.iss))) return 'invalid_token';
  if (typeof c.exp !== 'number' || c.exp + skew < o.nowSec || (typeof c.iat === 'number' && c.iat - skew > o.nowSec)) return 'expired_token';
  if (c.aud !== o.audience) return 'wrong_audience';
  return c.email === o.serviceAccountEmail && c.email_verified === true ? null : 'wrong_sender';
}

export function verifyPlayRtdnPush(auth: string | undefined, rawBody: string, opts: PlayRtdnOptions): PlayRtdnResult {
  const claims = verifiedClaims(auth, opts.jwks);
  if (!claims) return fail('invalid_token');
  const bad = claimFailure(claims, opts);
  if (bad) return fail(bad);
  const message = json(rawBody)?.message as Record<string, unknown> | undefined;
  const notification = json(fromB64(message?.data, 'base64'));
  if (typeof message?.messageId !== 'string' || !message.messageId || !notification) return fail('invalid_payload');
  if (notification.packageName !== opts.packageName) return fail('wrong_package');
  return { ok: true, messageId: message.messageId, notification };
}
