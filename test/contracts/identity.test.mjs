import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IDENTITY_CONTRACT_VERSION,
  parsePasskeyRegisterRequest,
  parsePasskeyAssertRequest,
  parseOAuthTokenRequest,
} from '../../packages/contracts/src/index.ts';

test('identity contract exports a semver version', () => {
  assert.match(IDENTITY_CONTRACT_VERSION, /^\d+\.\d+\.\d+$/);
});

test('parsePasskeyRegisterRequest accepts valid payloads and rejects missing or bad fields', () => {
  const base = { challenge: 'c1', credentialId: 'cred1', publicKey: 'pk1', clientDataJSON: 'cd1', authenticatorData: 'ad1' };
  assert.deepEqual(parsePasskeyRegisterRequest(base), { ok: true, value: base });
  assert.deepEqual(parsePasskeyRegisterRequest({ ...base, anonymousPlayerId: 'anon-1' }), {
    ok: true,
    value: { ...base, anonymousPlayerId: 'anon-1' },
  });
  assert.equal(parsePasskeyRegisterRequest({ ...base, challenge: '' }).ok, false);
  assert.equal(parsePasskeyRegisterRequest({ ...base, anonymousPlayerId: '' }).ok, false);
  assert.equal(parsePasskeyRegisterRequest(null).ok, false);
});

test('parsePasskeyAssertRequest accepts valid payloads and ignores inherited keys', () => {
  const valid = { challenge: 'c1', credentialId: 'cred1', clientDataJSON: 'cd1', authenticatorData: 'ad1', signature: 'sig1' };
  assert.deepEqual(parsePasskeyAssertRequest(valid), { ok: true, value: valid });
  const inherited = Object.create(valid);
  assert.equal(parsePasskeyAssertRequest(inherited).ok, false);
  assert.equal(parsePasskeyAssertRequest({ ...valid, signature: 123 }).ok, false);
});

test('parseOAuthTokenRequest validates provider, token, nonce and optional anonymousPlayerId', () => {
  const apple = { provider: 'apple', idToken: 'jwt.a.b', nonce: 'n1', anonymousPlayerId: 'anon-2' };
  assert.deepEqual(parseOAuthTokenRequest(apple), { ok: true, value: apple });
  assert.equal(parseOAuthTokenRequest({ provider: 'google', idToken: 'jwt.a.b', nonce: 'n1' }).ok, true);
  assert.equal(parseOAuthTokenRequest({ provider: 'github', idToken: 'jwt.a.b', nonce: 'n1' }).ok, false);
  assert.equal(parseOAuthTokenRequest({ provider: 'apple', idToken: 'jwt.a.b', nonce: '' }).ok, false);
  assert.equal(parseOAuthTokenRequest({ provider: 'apple', idToken: 'x'.repeat(8193), nonce: 'n1' }).ok, false);
});
