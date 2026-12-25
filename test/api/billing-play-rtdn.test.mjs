import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyPlayRtdnPush } from '../../services/api/src/billing/index.ts';

const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const attacker = generateKeyPairSync('rsa', { modulusLength: 2048 });
const JWKS = [{ ...google.publicKey.export({ format: 'jwk' }), kid: 'g1' }];
const NOW = 1_800_000_000;
const OPTS = { jwks: JWKS, audience: 'https://api.rift.test/v1/billing/play/rtdn', serviceAccountEmail: 'rtdn@rift.iam.gserviceaccount.com', packageName: 'app.rift', nowSec: NOW };
const CLAIMS = { iss: 'https://accounts.google.com', aud: OPTS.audience, email: OPTS.serviceAccountEmail, email_verified: true, iat: NOW - 10, exp: NOW + 3590 };
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function bearer(claims = CLAIMS, { key = google.privateKey, kid = 'g1', alg = 'RS256' } = {}) {
  const head = `${b64u({ alg, kid, typ: 'JWT' })}.${b64u(claims)}`;
  return `Bearer ${head}.${sign('sha256', Buffer.from(head), key).toString('base64url')}`;
}
const NOTE = { version: '1.0', packageName: 'app.rift', eventTimeMillis: String(NOW * 1000), subscriptionNotification: { notificationType: 2, purchaseToken: 'tok-1' } };
const body = (note = NOTE, messageId = 'm-1') => JSON.stringify({
  message: { data: Buffer.from(JSON.stringify(note)).toString('base64'), messageId }, subscription: 'projects/rift/subscriptions/rtdn',
});

test('a Google-signed push for our audience and service account returns the notification and its message id', () => {
  assert.deepEqual(verifyPlayRtdnPush(bearer(), body(), OPTS), { ok: true, messageId: 'm-1', notification: NOTE });
});

test('forged tokens are rejected: missing, unsigned, signed by another key, unknown kid, tampered claims, wrong issuer', () => {
  const [h, , s] = bearer().split('.');
  const forged = [
    undefined, 'Basic abc', bearer(CLAIMS, { alg: 'none' }), bearer(CLAIMS, { key: attacker.privateKey }),
    bearer(CLAIMS, { kid: 'other' }), `${h}.${b64u({ ...CLAIMS, email: 'evil@x.test' })}.${s}`,
    bearer({ ...CLAIMS, iss: 'https://evil.test' }),
  ];
  for (const auth of forged) assert.deepEqual(verifyPlayRtdnPush(auth, body(), OPTS), { ok: false, reason: 'invalid_token' }, String(auth).slice(0, 30));
});

test('an expired token (a replay after its lifetime) or one issued in the future is rejected', () => {
  assert.equal(verifyPlayRtdnPush(bearer(), body(), { ...OPTS, nowSec: NOW + 3600 + 61 }).reason, 'expired_token');
  assert.equal(verifyPlayRtdnPush(bearer({ ...CLAIMS, iat: NOW + 120 }), body(), OPTS).reason, 'expired_token');
  assert.equal(verifyPlayRtdnPush(bearer(), body(), { ...OPTS, nowSec: NOW + 3600 + 30 }).ok, true, 'within skew');
});

test('a valid Google token minted for another endpoint or another sender is rejected', () => {
  assert.equal(verifyPlayRtdnPush(bearer({ ...CLAIMS, aud: 'https://other.test' }), body(), OPTS).reason, 'wrong_audience');
  assert.equal(verifyPlayRtdnPush(bearer({ ...CLAIMS, email: 'someone@else.test' }), body(), OPTS).reason, 'wrong_sender');
  assert.equal(verifyPlayRtdnPush(bearer({ ...CLAIMS, email_verified: false }), body(), OPTS).reason, 'wrong_sender');
});

test('a bad envelope or another app\'s notification is rejected after the token checks', () => {
  for (const raw of ['nope', '{}', JSON.stringify({ message: { data: 'bm90IGpzb24=', messageId: 'm' } }), body(NOTE, '')]) {
    assert.equal(verifyPlayRtdnPush(bearer(), raw, OPTS).reason, 'invalid_payload', raw.slice(0, 30));
  }
  assert.equal(verifyPlayRtdnPush(bearer(), body({ ...NOTE, packageName: 'com.other' }), OPTS).reason, 'wrong_package');
});

test('a JWKS entry with no modulus or exponent verifies nothing', () => {
  const { n: _n, ...noN } = JWKS[0], { e: _e, ...noE } = JWKS[0];
  for (const jwk of [noN, noE]) assert.deepEqual(verifyPlayRtdnPush(bearer(), body(), { ...OPTS, jwks: [jwk] }), { ok: false, reason: 'invalid_token' });
});
