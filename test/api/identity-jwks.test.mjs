import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createLiveIdentityVerifier } from '../../services/api/src/identity/crypto.ts';
import { createJwksKeyResolver, JWKS_URLS } from '../../services/api/src/identity/jwks.ts';

const rsa = (kid) => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' } };
};
const b64u = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const idToken = (key, claims) => {
  const signed = `${b64u({ alg: 'RS256', kid: key.kid })}.${b64u(claims)}`;
  return `${signed}.${sign('sha256', Buffer.from(signed), key.privateKey).toString('base64url')}`;
};

/** A fake provider endpoint: serves `published[url]`, counts calls, and can fail. */
function fakeFetch(published, { cacheControl = null } = {}) {
  const calls = [];
  const state = { down: false };
  const fetch = async (url) => {
    calls.push(url);
    if (state.down) throw new Error('network down');
    const body = published[url];
    return { ok: body !== undefined, headers: { get: (n) => (n === 'cache-control' ? cacheControl : null) }, json: async () => body };
  };
  return { fetch, calls, state };
}

test('a Google ID token signed by a published key verifies through the live verifier', async () => {
  const key = rsa('g1');
  const { fetch, calls } = fakeFetch({ [JWKS_URLS.google]: { keys: [key.jwk] } });
  const now = 1_000_000;
  const verifier = createLiveIdentityVerifier({
    allowedOrigins: [], audiences: { apple: [], google: ['rift-web'] }, now: () => now,
    resolveKey: createJwksKeyResolver({ fetch, now: () => now }),
  });
  const claims = { iss: 'https://accounts.google.com', aud: 'rift-web', sub: 'g-123', nonce: 'n1', exp: now / 1000 + 60, email_verified: true };
  const res = await verifier.verifyOAuthToken({ provider: 'google', idToken: idToken(key, claims), nonce: 'n1' });
  assert.deepEqual(res, { ok: true, value: { provider: 'google', subject: 'g-123', emailVerified: true } });
  assert.deepEqual(calls, [JWKS_URLS.google]);
  const forged = await verifier.verifyOAuthToken({ provider: 'google', idToken: idToken(rsa('g1'), claims), nonce: 'n1' });
  assert.deepEqual(forged, { ok: false, code: 'invalid_token' });
});

test('a key set is cached for its max-age, then fetched again', async () => {
  const key = rsa('a1');
  const { fetch, calls } = fakeFetch({ [JWKS_URLS.apple]: { keys: [key.jwk] } }, { cacheControl: 'public, max-age=300' });
  let now = 0;
  const resolve = createJwksKeyResolver({ fetch, now: () => now });
  assert.ok(await resolve('apple', 'a1'));
  now = 299_000;
  assert.ok(await resolve('apple', 'a1'));
  assert.equal(calls.length, 1);
  now = 300_000;
  assert.ok(await resolve('apple', 'a1'));
  assert.equal(calls.length, 2);
});

test('an unknown kid refetches at most once per minRefetchMs and then resolves to null', async () => {
  const old = rsa('k-old');
  const published = { [JWKS_URLS.google]: { keys: [old.jwk] } };
  const { fetch, calls } = fakeFetch(published);
  let now = 0;
  const resolve = createJwksKeyResolver({ fetch, now: () => now, minRefetchMs: 60_000 });
  assert.ok(await resolve('google', 'k-old'));
  assert.equal(await resolve('google', 'made-up'), null);
  assert.equal(calls.length, 1, 'a kid unknown right after a fetch does not refetch');
  const rotated = rsa('k-new');
  published[JWKS_URLS.google] = { keys: [old.jwk, rotated.jwk] };
  now = 60_000;
  assert.ok(await resolve('google', 'k-new'), 'a rotated key is picked up');
  assert.equal(calls.length, 2);
});

test('concurrent lookups share one fetch, and the providers keep separate sets', async () => {
  const a = rsa('shared-kid');
  const g = rsa('shared-kid');
  const { fetch, calls } = fakeFetch({ [JWKS_URLS.apple]: { keys: [a.jwk] }, [JWKS_URLS.google]: { keys: [g.jwk] } });
  const resolve = createJwksKeyResolver({ fetch, now: () => 0 });
  const [x, y] = await Promise.all([resolve('apple', 'shared-kid'), resolve('apple', 'shared-kid')]);
  assert.equal(x, y);
  const gk = await resolve('google', 'shared-kid');
  assert.notEqual(gk.export({ format: 'jwk' }).n, x.export({ format: 'jwk' }).n);
  assert.deepEqual(calls, [JWKS_URLS.apple, JWKS_URLS.google]);
});

test('encryption, symmetric and malformed keys are skipped; a failed fetch is provider_unavailable', async () => {
  const good = rsa('ok');
  const enc = { ...rsa('enc').jwk, use: 'enc' };
  const body = { keys: [enc, { kty: 'oct', kid: 'hmac', k: 'c2VjcmV0' }, { kty: 'EC', kid: 'broken', crv: 'P-999', x: 'AA', y: 'AA' }, null, good.jwk] };
  const { fetch, state } = fakeFetch({ [JWKS_URLS.google]: body, [JWKS_URLS.apple]: { nokeys: true } });
  const resolve = createJwksKeyResolver({ fetch, now: () => 0, minRefetchMs: 0 });
  assert.ok(await resolve('google', 'ok'));
  for (const kid of ['enc', 'hmac', 'broken']) assert.equal(await resolve('google', kid), null, kid);
  await assert.rejects(resolve('apple', 'x'), /no keys array/);

  state.down = true;
  const verifier = createLiveIdentityVerifier({
    allowedOrigins: [], audiences: { apple: [], google: ['rift-web'] }, now: () => 0,
    resolveKey: createJwksKeyResolver({ fetch, now: () => 0 }),
  });
  const res = await verifier.verifyOAuthToken({ provider: 'google', idToken: idToken(good, { sub: 's' }), nonce: 'n' });
  assert.deepEqual(res, { ok: false, code: 'provider_unavailable' });
});

test('a fetch that never answers is aborted, and the next lookup fetches again', async () => {
  const key = rsa('late');
  let hang = true;
  const calls = [];
  const fetch = (url, { signal }) => {
    calls.push(url);
    if (!hang) return Promise.resolve({ ok: true, headers: { get: () => null }, json: async () => ({ keys: [key.jwk] }) });
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  };
  const resolve = createJwksKeyResolver({ fetch, now: () => 0, fetchTimeoutMs: 20 });
  const awake = setTimeout(() => {}, 5_000); // AbortSignal.timeout's timer is unref'd; keep the test's loop running
  await assert.rejects(resolve('apple', 'late'));
  clearTimeout(awake);
  hang = false;
  assert.ok(await resolve('apple', 'late'));
  assert.equal(calls.length, 2);
});
