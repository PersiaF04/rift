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

test('passkey verifier validates WebAuthn frames, rpIdHash, origin, flags, challenge and key', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const edPem = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const verifier = createLiveIdentityVerifier({
    allowedOrigins: ['https://rift.app'], audiences: { apple: [], google: [] }, resolveKey: async () => null, now: () => 10_000,
  });
  const regCh = { challenge: 'c-reg', rpId: 'rift.app', kind: 'register', expiresAt: new Date(20_000).toISOString() };
  const mkReg = (ov = {}) => ({
    challenge: 'c-reg', credentialId: 'cred-1', publicKey: pem,
    clientDataJSON: b64u(JSON.stringify({ type: ov.type ?? 'webauthn.create', challenge: ov.ch ?? 'c-reg', origin: ov.origin ?? 'https://rift.app' })),
    authenticatorData: (ov.ad ?? makeAuthData(ov.rpId ?? 'rift.app', 1, ov.flags ?? 0x01)).toString('base64url'),
    ...(ov.pk !== undefined ? { publicKey: ov.pk } : {}),
  });
  assert.deepEqual(await verifier.verifyPasskeyRegister(mkReg(), regCh), { ok: true, value: { credentialId: 'cred-1', publicKey: pem, signCount: 1 } });
  assert.equal((await verifier.verifyPasskeyRegister(mkReg({ type: 'webauthn.get' }), regCh)).code, 'invalid_challenge');
  assert.equal((await verifier.verifyPasskeyRegister(mkReg({ ch: 'wrong' }), regCh)).code, 'invalid_challenge');
  assert.equal((await verifier.verifyPasskeyRegister(mkReg({ flags: 0x00 }), regCh)).code, 'invalid_challenge');
  assert.equal((await verifier.verifyPasskeyRegister(mkReg({ ad: Buffer.alloc(36) }), regCh)).code, 'invalid_challenge');
  assert.equal((await verifier.verifyPasskeyRegister(mkReg({ pk: 'not-a-key' }), regCh)).code, 'invalid_credential');
  assert.equal((await verifier.verifyPasskeyRegister(mkReg({ pk: edPem }), regCh)).code, 'invalid_credential');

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

test('OIDC JWT verifier enforces RS256/ES256 signatures, key types, claims, resolver errors and timeouts', async () => {
  const rsa1 = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const rsa2 = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const rsaPem = rsa1.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const makeJwt = (hdr, claims, key = rsa1.privateKey, opts = {}) => {
    const body = `${b64u(JSON.stringify(hdr))}.${b64u(JSON.stringify(claims))}`;
    const sig = key ? sign('sha256', Buffer.from(body), opts.dsaEncoding ? { key, dsaEncoding: opts.dsaEncoding } : key).toString('base64url') : '';
    return `${body}.${sig}`;
  };
  const keys = { k1: rsa1.publicKey, kPem: rsaPem, kEc: ec.publicKey };
  const verifier = createLiveIdentityVerifier({
    allowedOrigins: [], audiences: { apple: ['com.rift.app'], google: ['google-cid'] }, resolveKeyTimeoutMs: 25, now: () => 50_000,
    resolveKey: async (_p, kid) => (kid === 'throw' ? Promise.reject(new Error('down')) : kid === 'hang' ? new Promise(() => {}) : keys[kid] ?? null),
  });
  const base = { iss: 'https://accounts.google.com', aud: 'google-cid', sub: 'g1', exp: 60, nonce: 'n1' };
  const verify = (provider, idToken, nonce = 'n1') => verifier.verifyOAuthToken({ provider, idToken, nonce });
  const okApple = makeJwt({ alg: 'RS256', kid: 'k1' }, { iss: 'https://appleid.apple.com', aud: 'com.rift.app', sub: 'a1', exp: 60, nonce: 'n1', email_verified: 'true' });
  assert.deepEqual(await verify('apple', okApple), { ok: true, value: { provider: 'apple', subject: 'a1', emailVerified: true } });
  assert.equal((await verify('google', makeJwt({ alg: 'RS256', kid: 'kPem' }, base))).ok, true);
  const okEs = makeJwt({ alg: 'ES256', kid: 'kEc' }, base, ec.privateKey, { dsaEncoding: 'ieee-p1363' });
  assert.equal((await verify('google', okEs)).ok, true);
  const [eh, , es] = okEs.split('.');
  const badCases = [
    [`${eh}.${b64u(JSON.stringify({ ...base, sub: 'evil' }))}.${es}`, 'invalid_token'],
    [makeJwt({ alg: 'RS256', kid: 'k1' }, base, rsa2.privateKey), 'invalid_token'],
    [makeJwt({ alg: 'RS256', kid: 'missing' }, base), 'invalid_token'],
    [makeJwt({ alg: 'RS256', kid: 'kEc' }, base), 'invalid_token'],
    [makeJwt({ alg: 'none', kid: 'k1' }, base, null), 'invalid_token'],
    [makeJwt({ alg: 'RS256', kid: 'k1' }, { ...base, iss: 'https://evil.example' }), 'invalid_token'],
    [makeJwt({ alg: 'RS256', kid: 'k1' }, { ...base, aud: 'other' }), 'audience_mismatch'],
    [makeJwt({ alg: 'RS256', kid: 'k1' }, { ...base, exp: 40 }), 'invalid_token'],
    [makeJwt({ alg: 'RS256', kid: 'k1' }, { ...base, nbf: 55 }), 'invalid_token'],
    [makeJwt({ alg: 'RS256', kid: 'k1' }, { ...base, nonce: 'other' }), 'nonce_mismatch'],
    [makeJwt({ alg: 'RS256', kid: 'throw' }, base), 'provider_unavailable'],
    [makeJwt({ alg: 'RS256', kid: 'hang' }, base), 'provider_unavailable'],
  ];
  for (const [tok, code] of badCases) assert.equal((await verify('google', tok)).code, code);
});
