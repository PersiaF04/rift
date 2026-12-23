import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { createPasskeyVerifier } from '../../services/api/src/identity/passkey.ts';

const b64u = (v) => Buffer.from(v).toString('base64url');
const authData = (rpId, count, flags = 0x05) => {
  const b = Buffer.alloc(37);
  createHash('sha256').update(rpId).digest().copy(b, 0);
  b[32] = flags;
  b.writeUInt32BE(count, 33);
  return b;
};
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = (k) => k.export({ type: 'spki', format: 'pem' }).toString();
const verifier = createPasskeyVerifier({ rpId: 'rift.app', origins: ['https://rift.app'] });
const ch = (kind, challenge) => ({ challenge, rpId: 'rift.app', kind, expiresAt: new Date(20_000).toISOString() });

const mkReg = (o = {}) => ({
  challenge: 'c1', credentialId: 'cred-1', publicKey: o.pk ?? pem(ec.publicKey),
  clientDataJSON: b64u(JSON.stringify({ type: o.type ?? 'webauthn.create', challenge: o.ch ?? 'c1', origin: o.origin ?? 'https://rift.app' })),
  authenticatorData: (o.ad ?? authData(o.rpId ?? 'rift.app', 0, o.flags ?? 0x05)).toString('base64url'),
});

test('register accepts a valid frame (0 sign count) and rejects each bad check', async () => {
  const c = ch('register', 'c1');
  assert.deepEqual(await verifier.verifyPasskeyRegister(mkReg(), c), { ok: true, value: { credentialId: 'cred-1', publicKey: pem(ec.publicKey), signCount: 0 } });
  for (const o of [{ type: 'webauthn.get' }, { ch: 'other' }, { origin: 'https://evil.example' }, { rpId: 'evil.app' }, { flags: 0x01 }, { flags: 0x04 }, { ad: Buffer.alloc(36) }]) {
    assert.equal((await verifier.verifyPasskeyRegister(mkReg(o), c)).code, 'invalid_challenge', JSON.stringify(o));
  }
  const ed = pem(generateKeyPairSync('ed25519').publicKey);
  const p384 = pem(generateKeyPairSync('ec', { namedCurve: 'P-384' }).publicKey);
  const rsa1024 = pem(generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey);
  for (const pk of ['not-a-key', ed, p384, rsa1024]) assert.equal((await verifier.verifyPasskeyRegister(mkReg({ pk }), c)).code, 'invalid_credential');
  for (const clientDataJSON of ['!!!not-base64url!!!', b64u('not-json')]) {
    assert.equal((await verifier.verifyPasskeyRegister({ ...mkReg(), clientDataJSON }, c)).code, 'invalid_challenge');
  }
  assert.equal((await verifier.verifyPasskeyRegister(mkReg(), { ...c, rpId: 'evil.app' })).code, 'invalid_challenge');
});

test('assert verifies ES256 and RS256 signatures and rejects each bad check', async () => {
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const mk = (priv, o = {}) => {
    const cd = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: o.ch ?? 'c2', origin: o.origin ?? 'https://rift.app' }));
    const ad = authData(o.rpId ?? 'rift.app', 7, o.flags ?? 0x05);
    const sig = sign('sha256', Buffer.concat([ad, createHash('sha256').update(cd).digest()]), priv);
    if (o.tamper) sig[sig.length - 1] ^= 0xff;
    return { challenge: 'c2', credentialId: 'cred-1', clientDataJSON: cd.toString('base64url'), authenticatorData: ad.toString('base64url'), signature: sig.toString('base64url') };
  };
  const c = ch('assert', 'c2');
  const ok = { ok: true, value: { credentialId: 'cred-1', signCount: 7 } };
  assert.deepEqual(await verifier.verifyPasskeyAssert(mk(ec.privateKey), c, pem(ec.publicKey)), ok);
  assert.deepEqual(await verifier.verifyPasskeyAssert(mk(rsa.privateKey), c, pem(rsa.publicKey)), ok);
  for (const o of [{ ch: 'other' }, { origin: 'https://evil.example' }, { rpId: 'evil.app' }, { flags: 0x01 }]) {
    assert.equal((await verifier.verifyPasskeyAssert(mk(ec.privateKey, o), c, pem(ec.publicKey))).code, 'invalid_challenge', JSON.stringify(o));
  }
  assert.equal((await verifier.verifyPasskeyAssert(mk(ec.privateKey, { tamper: true }), c, pem(ec.publicKey))).code, 'invalid_credential');
  const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  assert.equal((await verifier.verifyPasskeyAssert(mk(other.privateKey), c, pem(ec.publicKey))).code, 'invalid_credential');
  assert.equal((await verifier.verifyPasskeyAssert(mk(ec.privateKey), c, 'garbage')).code, 'invalid_credential');
});

test('assert rejects a payload changed after signing (sign count or client data), as invalid_credential', async () => {
  const c = ch('assert', 'c3');
  const cd = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: 'c3', origin: 'https://rift.app' }));
  const ad = authData('rift.app', 7);
  const sig = sign('sha256', Buffer.concat([ad, createHash('sha256').update(cd).digest()]), ec.privateKey).toString('base64url');
  const frame = { challenge: 'c3', credentialId: 'cred-1', clientDataJSON: cd.toString('base64url'), authenticatorData: ad.toString('base64url'), signature: sig };
  assert.equal((await verifier.verifyPasskeyAssert(frame, c, pem(ec.publicKey))).ok, true);
  const bumped = Buffer.from(ad);
  bumped.writeUInt32BE(8, 33);
  const extraCd = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: 'c3', origin: 'https://rift.app', crossOrigin: false }));
  for (const tampered of [{ authenticatorData: bumped.toString('base64url') }, { clientDataJSON: extraCd.toString('base64url') }]) {
    assert.equal((await verifier.verifyPasskeyAssert({ ...frame, ...tampered }, c, pem(ec.publicKey))).code, 'invalid_credential', Object.keys(tampered)[0]);
  }
});
