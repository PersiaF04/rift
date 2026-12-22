import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IDENTITY_CONTRACT_VERSION,
  parsePasskeyRegisterRequest,
  parsePasskeyAssertRequest,
  parseOAuthTokenRequest,
  parsePasskeyChallengeRequest,
  parseOAuthNonceRequest,
  parseOAuthNonceResponse,
  AUTH_ERROR_STATUS,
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

test('contract version is 1.0.0', () => {
  assert.equal(IDENTITY_CONTRACT_VERSION, '1.0.0');
});

test('register request carries an optional attestationObject, still backward compatible', () => {
  const base = { challenge: 'c1', credentialId: 'cred1', publicKey: 'pk1', clientDataJSON: 'cd1', authenticatorData: 'ad1' };
  assert.deepEqual(parsePasskeyRegisterRequest({ ...base, attestationObject: 'att' }), { ok: true, value: { ...base, attestationObject: 'att' } });
  assert.equal(parsePasskeyRegisterRequest({ ...base, attestationObject: '' }).ok, false);
  assert.equal(parsePasskeyRegisterRequest({ ...base, attestationObject: 5 }).ok, false);
  assert.equal(parsePasskeyRegisterRequest({ ...base, attestationObject: 'x'.repeat(8193) }).ok, false);
});

test('parsePasskeyChallengeRequest accepts only register or assert', () => {
  assert.deepEqual(parsePasskeyChallengeRequest({ kind: 'assert' }), { ok: true, value: { kind: 'assert' } });
  assert.equal(parsePasskeyChallengeRequest({ kind: 'other' }).ok, false);
  assert.equal(parsePasskeyChallengeRequest({}).ok, false);
  assert.equal(parsePasskeyChallengeRequest(Object.create({ kind: 'register' })).ok, false);
  assert.equal(parsePasskeyChallengeRequest([]).ok, false);
});

test('oauth nonce request and response parsers validate shape', () => {
  assert.deepEqual(parseOAuthNonceRequest({ provider: 'apple' }), { ok: true, value: { provider: 'apple' } });
  assert.equal(parseOAuthNonceRequest({ provider: 'github' }).ok, false);
  assert.equal(parseOAuthNonceRequest(null).ok, false);
  const res = { nonce: 'n1', expiresAt: '2026-12-22T08:00:00.000Z' };
  assert.deepEqual(parseOAuthNonceResponse(res), { ok: true, value: res });
  assert.equal(parseOAuthNonceResponse({ nonce: 'n1', expiresAt: 'soon' }).ok, false);
  assert.equal(parseOAuthNonceResponse({ nonce: '', expiresAt: res.expiresAt }).ok, false);
});

test('AUTH_ERROR_STATUS maps every error code to an HTTP status and is frozen', () => {
  const codes = ['invalid_challenge', 'expired_challenge', 'invalid_credential', 'sign_count_replay', 'invalid_token',
    'audience_mismatch', 'nonce_mismatch', 'account_exists', 'provider_unavailable'];
  assert.deepEqual(Object.keys(AUTH_ERROR_STATUS).sort(), [...codes].sort());
  assert.equal(AUTH_ERROR_STATUS.provider_unavailable, 503);
  assert.equal(AUTH_ERROR_STATUS.account_exists, 409);
  assert.ok(Object.isFrozen(AUTH_ERROR_STATUS));
});
