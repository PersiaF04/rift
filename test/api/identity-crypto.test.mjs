import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { createLiveIdentityVerifier } from '../../services/api/src/identity/crypto.ts';

const b64u = (v) => Buffer.from(v).toString('base64url');
const makeAuthData = (rpId, signCount, flags = 0x01) => {
  const b = Buffer.alloc(37);
  createHash('sha256').update(rpId).digest().copy(b, 0);
  b[32] = flags;
  b.writeUInt32BE(signCount, 33);
  return b;
};

test('passkey verifier validates WebAuthn register/assert frames, rpIdHash, origin and ECDSA signature', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const verifier = createLiveIdentityVerifier({
    allowedOrigins: ['https://rift.app'], audiences: { apple: [], google: [] }, resolveKey: async () => null, now: () => 10_000,
  });
  const regCh = { challenge: 'c-reg', rpId: 'rift.app', kind: 'register', expiresAt: new Date(20_000).toISOString() };
  const reg = await verifier.verifyPasskeyRegister({
    challenge: 'c-reg', credentialId: 'cred-1', publicKey: pem,
    clientDataJSON: b64u(JSON.stringify({ type: 'webauthn.create', challenge: 'c-reg', origin: 'https://rift.app' })),
    authenticatorData: makeAuthData('rift.app', 1).toString('base64url'),
  }, regCh);
  assert.deepEqual(reg, { ok: true, value: { credentialId: 'cred-1', publicKey: pem, signCount: 1 } });

  const assertCh = { challenge: 'c-get', rpId: 'rift.app', kind: 'assert', expiresAt: new Date(20_000).toISOString() };
  const mkAssert = (origin, rpId, tamper = false) => {
    const cd = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: 'c-get', origin }));
    const ad = makeAuthData(rpId, 2);
    const sig = sign('sha256', Buffer.concat([ad, createHash('sha256').update(cd).digest()]), privateKey);
    if (tamper) sig[0] ^= 0xff;
    return { challenge: 'c-get', credentialId: 'cred-1', clientDataJSON: cd.toString('base64url'), authenticatorData: ad.toString('base64url'), signature: sig.toString('base64url') };
  };
  assert.deepEqual(await verifier.verifyPasskeyAssert(mkAssert('https://rift.app', 'rift.app'), assertCh, pem), { ok: true, value: { credentialId: 'cred-1', signCount: 2 } });
  assert.equal((await verifier.verifyPasskeyAssert(mkAssert('https://evil.example', 'rift.app'), assertCh, pem)).code, 'invalid_challenge');
  assert.equal((await verifier.verifyPasskeyAssert(mkAssert('https://rift.app', 'other.app'), assertCh, pem)).code, 'invalid_challenge');
  assert.equal((await verifier.verifyPasskeyAssert(mkAssert('https://rift.app', 'rift.app', true), assertCh, pem)).code, 'invalid_credential');
});

test('Apple and Google OIDC JWT verifier enforces signature, alg allowlist, iss, aud, exp and nonce', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const makeJwt = (hdr, claims, key = privateKey) => {
    const body = `${b64u(JSON.stringify(hdr))}.${b64u(JSON.stringify(claims))}`;
    const sig = key ? sign('sha256', Buffer.from(body), key).toString('base64url') : '';
    return `${body}.${sig}`;
  };
  const verifier = createLiveIdentityVerifier({
    allowedOrigins: [], audiences: { apple: ['com.rift.app'], google: ['google-cid'] },
    resolveKey: async (_p, kid) => (kid === 'k1' ? publicKey : null), now: () => 50_000,
  });
  const okApple = makeJwt({ alg: 'RS256', kid: 'k1' }, { iss: 'https://appleid.apple.com', aud: 'com.rift.app', sub: 'a1', exp: 60, nonce: 'n1', email_verified: 'true' });
  assert.deepEqual(await verifier.verifyOAuthToken({ provider: 'apple', idToken: okApple, nonce: 'n1' }), { ok: true, value: { provider: 'apple', subject: 'a1', emailVerified: true } });
  const algNone = makeJwt({ alg: 'none', kid: 'k1' }, { iss: 'https://accounts.google.com', aud: 'google-cid', sub: 'g1', exp: 60, nonce: 'n1' }, null);
  assert.equal((await verifier.verifyOAuthToken({ provider: 'google', idToken: algNone, nonce: 'n1' })).code, 'invalid_token');
  const badAud = makeJwt({ alg: 'RS256', kid: 'k1' }, { iss: 'https://accounts.google.com', aud: 'other', sub: 'g1', exp: 60, nonce: 'n1' });
  assert.equal((await verifier.verifyOAuthToken({ provider: 'google', idToken: badAud, nonce: 'n1' })).code, 'audience_mismatch');
  const expired = makeJwt({ alg: 'RS256', kid: 'k1' }, { iss: 'https://accounts.google.com', aud: 'google-cid', sub: 'g1', exp: 40, nonce: 'n1' });
  assert.equal((await verifier.verifyOAuthToken({ provider: 'google', idToken: expired, nonce: 'n1' })).code, 'invalid_token');
  const badNonce = makeJwt({ alg: 'RS256', kid: 'k1' }, { iss: 'https://accounts.google.com', aud: 'google-cid', sub: 'g1', exp: 60, nonce: 'other' });
  assert.equal((await verifier.verifyOAuthToken({ provider: 'google', idToken: badNonce, nonce: 'n1' })).code, 'nonce_mismatch');
});
