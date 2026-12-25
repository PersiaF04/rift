import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createFakeIdentityVerifier, createIdentityService, createMemoryAccountStore,
  createMemoryChallengeStore, createMemoryCredentialStore, selectIdentityVerifier,
} from '../../services/api/src/identity/index.ts';

const replay = JSON.parse(readFileSync(new URL('../../fixtures/identity/replay.json', import.meta.url), 'utf8'));

const makeSvc = (ov = {}) => createIdentityService({
  verifier: ov.verifier ?? selectIdentityVerifier('replay', { replay }),
  challenges: ov.challenges ?? createMemoryChallengeStore(),
  credentials: ov.credentials ?? createMemoryCredentialStore(),
  accounts: ov.accounts ?? createMemoryAccountStore(),
  rpId: 'rift.app', now: () => (ov.clock ?? { t: 100_000 }).t, challengeTtlMs: ov.challengeTtlMs,
});

test('RIFT_PROVIDERS=replay signs in offline for passkey, Apple and Google and claims anonymous progress', async () => {
  const clock = { t: 100_000 };
  const svc = makeSvc({ clock, challengeTtlMs: 1_000 });
  const regCh = await svc.issueChallenge('register');
  const reg = await svc.registerPasskey({
    challenge: regCh.challenge, credentialId: 'cred-replay-1', publicKey: 'pk-replay-1',
    clientDataJSON: 'cd', authenticatorData: 'ad', anonymousPlayerId: 'anon-1',
  });
  assert.equal(reg.ok, true);
  assert.equal(reg.value.playerId, 'anon-1');
  assert.equal(reg.value.claimedFromAnonymousId, 'anon-1');

  const reused = await svc.registerPasskey({
    challenge: regCh.challenge, credentialId: 'cred-replay-1', publicKey: 'pk-replay-1', clientDataJSON: 'cd', authenticatorData: 'ad',
  });
  assert.equal(reused.code, 'expired_challenge');

  const assertCh = await svc.issueChallenge('assert');
  const signedIn = await svc.assertPasskey({
    challenge: assertCh.challenge, credentialId: 'cred-replay-1', clientDataJSON: 'cd', authenticatorData: 'ad', signature: 'sig',
  });
  assert.equal(signedIn.ok, true);
  assert.equal(signedIn.value.playerId, 'anon-1');

  const unknownCh = await svc.issueChallenge('assert');
  assert.equal((await svc.assertPasskey({ challenge: unknownCh.challenge, credentialId: 'missing', clientDataJSON: 'cd', authenticatorData: 'ad', signature: 'sig' })).code, 'invalid_credential');
  const wrongKind = await svc.issueChallenge('register');
  assert.equal((await svc.assertPasskey({ challenge: wrongKind.challenge, credentialId: 'cred-replay-1', clientDataJSON: 'cd', authenticatorData: 'ad', signature: 'sig' })).code, 'expired_challenge');
  const expCh = await svc.issueChallenge('assert');
  clock.t += 2_000;
  assert.equal((await svc.assertPasskey({ challenge: expCh.challenge, credentialId: 'cred-replay-1', clientDataJSON: 'cd', authenticatorData: 'ad', signature: 'sig' })).code, 'expired_challenge');

  const apple = await svc.signInWithOAuth({ provider: 'apple', idToken: 'apple-replay-token', nonce: 'nonce-apple-1', anonymousPlayerId: 'anon-2' });
  assert.equal(apple.ok, true);
  assert.equal(apple.value.playerId, 'anon-2');
  assert.equal((await svc.signInWithOAuth({ provider: 'apple', idToken: 'apple-replay-token', nonce: 'nonce-apple-1', anonymousPlayerId: 'anon-other' })).code, 'account_exists');
  assert.equal((await svc.signInWithOAuth({ provider: 'google', idToken: 'bad-tok', nonce: 'nonce-google-1' })).code, 'invalid_token');
  assert.equal((await svc.signInWithOAuth({ provider: 'google', idToken: 'google-replay-token', nonce: 'wrong' })).code, 'nonce_mismatch');
  const google = await svc.signInWithOAuth({ provider: 'google', idToken: 'google-replay-token', nonce: 'nonce-google-1' });
  assert.equal(google.ok, true);
  assert.equal(google.value.provider, 'google');
});

test('registerPasskey rejects duplicates and rolls back claim when credential save fails, and assertPasskey detects signCount replay', async () => {
  const accounts = createMemoryAccountStore();
  const svc = makeSvc({ accounts });
  const c1 = await svc.issueChallenge('register');
  assert.equal((await svc.registerPasskey({ challenge: c1.challenge, credentialId: 'cred-replay-1', publicKey: 'pk-replay-1', clientDataJSON: 'cd', authenticatorData: 'ad', anonymousPlayerId: 'anon-1' })).ok, true);
  const c2 = await svc.issueChallenge('register');
  assert.equal((await svc.registerPasskey({ challenge: c2.challenge, credentialId: 'cred-replay-1', publicKey: 'pk-replay-1', clientDataJSON: 'cd', authenticatorData: 'ad', anonymousPlayerId: 'anon-new' })).code, 'invalid_credential');
  assert.equal((await svc.signInWithOAuth({ provider: 'apple', idToken: 'apple-replay-token', nonce: 'nonce-apple-1', anonymousPlayerId: 'anon-new' })).ok, true);

  const failingCreds = { save: async () => false, find: async () => null, advanceSignCount: async () => false };
  const svcFail = makeSvc({ credentials: failingCreds });
  const c3 = await svcFail.issueChallenge('register');
  assert.equal((await svcFail.registerPasskey({ challenge: c3.challenge, credentialId: 'cred-replay-1', publicKey: 'pk-replay-1', clientDataJSON: 'cd', authenticatorData: 'ad', anonymousPlayerId: 'anon-rollback' })).code, 'invalid_credential');
  assert.equal((await svcFail.signInWithOAuth({ provider: 'google', idToken: 'google-replay-token', nonce: 'nonce-google-1', anonymousPlayerId: 'anon-rollback' })).ok, true);

  const fakeSvc = makeSvc({ verifier: createFakeIdentityVerifier() });
  const r = await fakeSvc.issueChallenge('register');
  assert.equal((await fakeSvc.registerPasskey({ challenge: r.challenge, credentialId: 'k1', publicKey: 'pk', clientDataJSON: 'cd', authenticatorData: 'ad' })).ok, true);
  const a1 = await fakeSvc.issueChallenge('assert');
  assert.equal((await fakeSvc.assertPasskey({ challenge: a1.challenge, credentialId: 'k1', clientDataJSON: 'cd', authenticatorData: 'ad', signature: 's' })).ok, true);
  const a2 = await fakeSvc.issueChallenge('assert');
  assert.equal((await fakeSvc.assertPasskey({ challenge: a2.challenge, credentialId: 'k1', clientDataJSON: 'cd', authenticatorData: 'ad', signature: 's' })).code, 'sign_count_replay');
});

test('selectIdentityVerifier supports replay and live modes and rejects unknown providers', () => {
  assert.ok(selectIdentityVerifier(undefined, { replay }));
  assert.ok(selectIdentityVerifier('live', { replay, live: { allowedOrigins: [], audiences: { apple: [], google: [] }, resolveKey: async () => null, now: () => 0 } }));
  assert.throws(() => selectIdentityVerifier('unknown', { replay }));
  assert.throws(() => selectIdentityVerifier('live', { replay }));
});
