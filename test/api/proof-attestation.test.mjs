import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  attestationModeFromEnv, checkAttestation, clientDataHash, createFakeVerifier,
  issueNonce, createMemoryNonceStore, createMemoryRateLimiter, createMemoryIntakeStore, submitProof,
} from '../../services/api/src/modules/proof/index.ts';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const B = sha('before-frame'), A = sha('after-frame');
const binding = (over = {}) => ({ nonce: 'n1', riftId: 'r1', beforeSha256: B, afterSha256: A, ...over });
const signed = (b, kind = 'app_attest') => ({ kind, nonce: b.nonce, token: 't', clientDataHash: clientDataHash(b) });
const prod = { verifier: createFakeVerifier(), mode: 'production' };
const replay = { verifier: createFakeVerifier(), mode: 'replay' };

test('mode defaults to production and replay never applies when NODE_ENV is production', () => {
  assert.equal(attestationModeFromEnv({}), 'production');
  assert.equal(attestationModeFromEnv({ RIFT_ATTESTATION_MODE: 'replay' }), 'replay');
  assert.equal(attestationModeFromEnv({ RIFT_ATTESTATION_MODE: 'replay', NODE_ENV: 'production' }), 'production');
  assert.equal(attestationModeFromEnv({ RIFT_ATTESTATION_MODE: 'REPLAY' }), 'production');
});

test('production rejects placeholder attestation even with a correct payload hash', async () => {
  const b = binding();
  assert.deepEqual(await checkAttestation(prod, signed(b, 'placeholder'), b), { ok: false, reason: 'placeholder_not_allowed' });
  assert.deepEqual(await checkAttestation(replay, signed(b, 'placeholder'), b), { ok: true });
  assert.deepEqual(await checkAttestation(replay, { kind: 'placeholder', nonce: 'n1', token: null }, { nonce: 'n1', riftId: 'r1' }), { ok: true });
});

test('production binds the attestation to nonce, Rift and both frame hashes', async () => {
  const b = binding(), att = signed(b);
  assert.deepEqual(await checkAttestation(prod, att, b), { ok: true });
  for (const tampered of [{ afterSha256: sha('edited') }, { beforeSha256: sha('edited') }, { riftId: 'r2' }, { nonce: 'n2' }]) {
    const res = await checkAttestation(prod, { ...att, nonce: tampered.nonce ?? att.nonce }, binding(tampered));
    assert.deepEqual(res, { ok: false, reason: 'payload_hash_mismatch' }, JSON.stringify(tampered));
  }
  assert.deepEqual(await checkAttestation(prod, { ...att, clientDataHash: undefined }, b), { ok: false, reason: 'payload_hash_mismatch' });
});

test('production requires well-formed SHA-256 frame hashes', async () => {
  for (const over of [{ beforeSha256: undefined }, { afterSha256: undefined }, { afterSha256: 'abc' }, { beforeSha256: B.toUpperCase() }]) {
    assert.deepEqual(await checkAttestation(prod, signed(binding()), binding(over)), { ok: false, reason: 'payload_hash_missing' });
  }
});

test('replay still enforces the binding when hashes are supplied', async () => {
  const b = binding();
  assert.deepEqual(await checkAttestation(replay, signed(b), binding({ afterSha256: sha('x') })), { ok: false, reason: 'payload_hash_mismatch' });
});

test('clientDataHash is length-prefixed so shifting characters between fields changes it', () => {
  const h = clientDataHash(binding({ nonce: 'ab', riftId: 'c' }));
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.notEqual(h, clientDataHash(binding({ nonce: 'a', riftId: 'bc' })));
});

test('the verifier receives the expected hash; a token over other frames fails', async () => {
  const seen = [];
  const verifier = { async verify(att, nonce, hash) { seen.push(hash); return createFakeVerifier().verify(att, nonce, hash); } };
  const b = binding();
  assert.deepEqual(await checkAttestation({ verifier, mode: 'production' }, signed(b), b), { ok: true });
  assert.deepEqual(seen, [clientDataHash(b)]);
  assert.deepEqual(await createFakeVerifier().verify(signed(b), 'n1', sha('other')), { ok: false, reason: 'payload_hash_mismatch' });
});

test('submitProof defaults to production: placeholder is rejected without burning the nonce', async () => {
  const t = 1_000_000, nonces = { store: createMemoryNonceStore(), now: () => t, ttlMs: 60_000 }, mem = createMemoryIntakeStore();
  let seq = 0;
  const deps = { intake: mem.store, nonces, verifier: createFakeVerifier(), now: () => t, newId: () => `id-${++seq}`,
    rateLimiter: createMemoryRateLimiter({ limit: 10, windowMs: 60_000, now: () => t }) };
  const n = await issueNonce(nonces, 'p1', 'r1');
  const b = binding({ nonce: n.value });
  const req = (attestation) => ({ riftId: 'r1', taskType: 'chore', effort: 2, nonce: n.value, attestation, beforeSha256: B, afterSha256: A, redaction: { verdict: 'passed', regionCount: 2, beforeSha256: B, afterSha256: A } });
  assert.deepEqual(await submitProof(deps, 'p1', 'k1', req(signed(b, 'placeholder'))), { ok: false, error: { kind: 'attestation_failed', reason: 'placeholder_not_allowed' } });
  assert.deepEqual(await submitProof(deps, 'p1', 'k1', { ...req(signed(b)), afterSha256: sha('edited') }), { ok: false, error: { kind: 'attestation_failed', reason: 'payload_hash_mismatch' } });
  assert.equal(mem.proofs.size, 0);
  assert.deepEqual(await submitProof(deps, 'p1', 'k1', req(signed(b))), { ok: true, receipt: { proofId: 'id-1', status: 'pending_verification' } });
  assert.equal(mem.proofs.get('id-1').afterSha256, A);
});
