import { createPublicKey } from 'node:crypto';
import type { JsonWebKeyInput, KeyObject } from 'node:crypto';
import type { OAuthProvider } from '../../../../packages/contracts/src/index.ts';
import type { KeyResolver } from './crypto.ts';

/** Where Apple and Google publish the keys that sign their ID tokens. */
export const JWKS_URLS: Record<OAuthProvider, string> = {
  apple: 'https://appleid.apple.com/auth/keys',
  google: 'https://www.googleapis.com/oauth2/v3/certs',
};

/** The part of `fetch` the resolver uses, so tests pass a fake and the server passes `globalThis.fetch`. */
export type JwksFetch = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;

export interface JwksResolverOptions {
  fetch: JwksFetch;
  now: () => number;
  urls?: Record<OAuthProvider, string>;
  /** How long a key set is kept when the response has no `Cache-Control: max-age`. */
  defaultTtlMs?: number;
  /** An unknown `kid` refetches a fresh set at most this often, so made-up kids can't flood the provider. */
  minRefetchMs?: number;
  /** A fetch still open after this is aborted, so a hung provider can't hold the shared fetch open for later lookups. */
  fetchTimeoutMs?: number;
}

type KeySet = { keys: Map<string, KeyObject>; fetchedAt: number; expiresAt: number };

const maxAgeMs = (cacheControl: string | null): number | null => {
  const m = /(?:^|[,\s])max-age=(\d+)/i.exec(cacheControl ?? '');
  return m ? Number(m[1]) * 1000 : null;
};

type Jwk = JsonWebKeyInput['key'] & { kid: string };

/** Signing keys only: RSA and EC JWKs with a kid. */
const isSigningJwk = (jwk: unknown): jwk is Jwk => {
  if (typeof jwk !== 'object' || jwk === null) return false;
  const { kid, kty, use } = jwk as { kid?: unknown; kty?: unknown; use?: unknown };
  return typeof kid === 'string' && kid !== '' && (kty === 'RSA' || kty === 'EC') && (use === undefined || use === 'sig');
};

/** A key Node can't import is skipped, not fatal: one bad entry mustn't lock out every sign-in. */
function importKeys(body: unknown): Map<string, KeyObject> {
  const list = typeof body === 'object' && body !== null ? (body as { keys?: unknown }).keys : undefined;
  if (!Array.isArray(list)) throw new Error('JWKS response has no keys array');
  const keys = new Map<string, KeyObject>();
  for (const jwk of list.filter(isSigningJwk)) {
    try { keys.set(jwk.kid, createPublicKey({ key: jwk, format: 'jwk' })); } catch { /* not a usable public key */ }
  }
  return keys;
}

/**
 * The `resolveKey` for `createLiveIdentityVerifier`: each provider's key set is cached for its `max-age`, and a kid the
 * cached set lacks (a key rotation) refetches once per `minRefetchMs`. A failed fetch throws, so the verifier answers
 * `provider_unavailable` rather than rejecting the sign-in; a kid the fresh set lacks resolves to null (an invalid token).
 */
export function createJwksKeyResolver(opts: JwksResolverOptions): KeyResolver {
  const urls = opts.urls ?? JWKS_URLS;
  const defaultTtl = opts.defaultTtlMs ?? 60 * 60_000;
  const minRefetch = opts.minRefetchMs ?? 60_000;
  const fetchTimeout = opts.fetchTimeoutMs ?? 5_000;
  const sets = new Map<OAuthProvider, KeySet>();
  const inFlight = new Map<OAuthProvider, Promise<KeySet>>();

  const load = (provider: OAuthProvider): Promise<KeySet> => {
    const pending = inFlight.get(provider);
    if (pending) return pending;
    const p = (async () => {
      const res = await opts.fetch(urls[provider], { signal: AbortSignal.timeout(fetchTimeout) });
      if (!res.ok) throw new Error(`JWKS fetch for ${provider} failed`);
      const keys = importKeys(await res.json());
      const at = opts.now();
      const set = { keys, fetchedAt: at, expiresAt: at + (maxAgeMs(res.headers.get('cache-control')) ?? defaultTtl) };
      sets.set(provider, set);
      return set;
    })().finally(() => inFlight.delete(provider));
    inFlight.set(provider, p);
    return p;
  };

  return async (provider, kid) => {
    const now = opts.now();
    let set = sets.get(provider);
    if (!set || set.expiresAt <= now || (!set.keys.has(kid) && now - set.fetchedAt >= minRefetch)) set = await load(provider);
    return set.keys.get(kid) ?? null;
  };
}
