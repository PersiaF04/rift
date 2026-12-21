import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createIdentityService, createMemoryAccountStore, createMemoryChallengeStore,
  createMemoryCredentialStore, selectIdentityVerifier,
} from '../../services/api/src/identity/index.ts';

const replay = JSON.parse(readFileSync(new URL('../../fixtures/identity/replay.json', import.meta.url), 'utf8'));

test('RIFT_PROVIDERS=replay signs in offline for passkey, Apple and Google and claims anonymous progress', async () => {
  const clock = { t: 100_000 };
  const svc = createIdentityService({
    verifier: selectIdentityVerifier('replay', { replay }),
    challenges: createMemoryChallengeStore(),
    credentials: createMemoryCredentialStore(),
    accounts: createMemoryAccountStore(),
    rpId: 'rift.app',
    now: () => clock.t,
  });

  const regCh = await svc.issueChallenge('register');
  const reg = await svc.registerPasskey({
    challenge: regCh.challenge, credentialId: 'cred-replay-1', publicKey: 'pk-replay-1',
    clientDataJSON: 'cd', authenticatorData: 'ad', anonymousPlayerId: 'anon-1',
  });
  assert.equal(reg.ok, true);
  assert.equal(reg.value.playerId, 'anon-1');
  assert.equal(reg.value.claimedFromAnonymousId, 'anon-1');

  const reused = await svc.registerPasskey({
    challenge: regCh.challenge, credentialId: 'cred-replay-1', publicKey: 'pk-replay-1',
    clientDataJSON: 'cd', authenticatorData: 'ad',
  });
  assert.equal(reused.code, 'expired_challenge');

  const assertCh = await svc.issueChallenge('assert');
  const replayCount = await svc.assertPasskey({
    challenge: assertCh.challenge, credentialId: 'cred-replay-1',
    clientDataJSON: 'cd', authenticatorData: 'ad', signature: 'sig',
  });
  assert.equal(replayCount.code, 'sign_count_replay');

  const apple = await svc.signInWithOAuth({ provider: 'apple', idToken: 'apple-replay-token', nonce: 'nonce-apple-1', anonymousPlayerId: 'anon-2' });
  assert.equal(apple.ok, true);
  assert.equal(apple.value.playerId, 'anon-2');

  const google = await svc.signInWithOAuth({ provider: 'google', idToken: 'google-replay-token', nonce: 'nonce-google-1' });
  assert.equal(google.ok, true);
  assert.equal(google.value.provider, 'google');
});

test('selectIdentityVerifier defaults to replay and rejects unknown providers', () => {
  assert.ok(selectIdentityVerifier(undefined, { replay }));
  assert.throws(() => selectIdentityVerifier('unknown', { replay }));
  assert.throws(() => selectIdentityVerifier('live', { replay }));
});
