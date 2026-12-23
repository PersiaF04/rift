import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createMemoryAccountStore,
  createMemoryChallengeStore,
  createMemoryCredentialStore,
} from '../../services/api/src/identity/port.ts';
import { createFakeIdentityVerifier, createReplayIdentityVerifier } from '../../services/api/src/identity/fakes.ts';

test('challenge store is single-use, expiring, kind-bound and concurrency-safe', async () => {
  const store = createMemoryChallengeStore();
  await store.insert('c1', { rpId: 'rift.app', kind: 'register', expiresAt: 2000, usedAt: null });
  assert.equal(await store.consume('c1', 'assert', 1000), null);
  const wins = await Promise.all([1, 2, 3].map(() => store.consume('c1', 'register', 1000)));
  assert.equal(wins.filter(Boolean).length, 1);
  await store.insert('c2', { rpId: 'rift.app', kind: 'assert', expiresAt: 1500, usedAt: null });
  assert.equal(await store.consume('c2', 'assert', 1500), null);
});

test('credential store rejects duplicates and signCount replay', async () => {
  const store = createMemoryCredentialStore();
  assert.equal(await store.save({ credentialId: 'k1', playerId: 'p1', publicKey: 'pk', signCount: 1 }), true);
  assert.equal(await store.save({ credentialId: 'k1', playerId: 'p1', publicKey: 'pk', signCount: 1 }), false);
  assert.equal(await store.advanceSignCount('k1', 1), false);
  assert.equal(await store.advanceSignCount('k1', 0), false);
  assert.equal(await store.advanceSignCount('k1', 2), true);
});

test('account store claims anonymous progress and guards against account collisions', async () => {
  const accounts = createMemoryAccountStore();
  const claimed = await accounts.resolveOrClaim('apple', 'sub-1', 'anon-42');
  assert.deepEqual(claimed, { ok: true, value: { playerId: 'anon-42', claimedFromAnonymousId: 'anon-42' } });
  assert.deepEqual(await accounts.resolveOrClaim('apple', 'sub-1', 'anon-99'), { ok: false, code: 'account_exists' });
  assert.deepEqual(await accounts.resolveOrClaim('google', 'sub-2', 'anon-42'), { ok: false, code: 'account_exists' });
});

test('replay verifier signs in offline from fixtures and ignores prototype keys', async () => {
  const raw = JSON.parse(readFileSync(new URL('../../fixtures/identity/replay.json', import.meta.url), 'utf8'));
  const replay = createReplayIdentityVerifier(raw);
  const ch = { challenge: 'c1', rpId: 'rift.app', kind: 'assert', expiresAt: new Date(5000).toISOString() };
  assert.equal((await replay.verifyPasskeyAssert({ challenge: 'c1', credentialId: 'cred-replay-1', clientDataJSON: 'cd', authenticatorData: 'ad', signature: 's' }, ch, 'pk-replay-1')).ok, true);
  assert.equal((await replay.verifyOAuthToken({ provider: 'apple', idToken: 'apple-replay-token', nonce: 'nonce-apple-1' })).ok, true);
  assert.equal((await replay.verifyOAuthToken({ provider: 'google', idToken: 'google-replay-token', nonce: 'wrong' })).code, 'nonce_mismatch');
  assert.equal((await replay.verifyOAuthToken({ provider: 'apple', idToken: 'constructor', nonce: 'x' })).code, 'invalid_token');
  assert.equal((await createFakeIdentityVerifier({ fail: 'provider_unavailable' }).verifyOAuthToken({ provider: 'google', idToken: 't', nonce: 'n' })).code, 'provider_unavailable');
});
