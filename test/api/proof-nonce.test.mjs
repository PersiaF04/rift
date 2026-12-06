import test from 'node:test';
import assert from 'node:assert/strict';
import { issueNonce, consumeNonce, createMemoryNonceStore, createFakeVerifier } from '../../services/api/src/modules/proof/index.ts';

const mk = () => {
  const clock = { t: 1_000_000 };
  return { clock, deps: { store: createMemoryNonceStore(), now: () => clock.t, ttlMs: 1000 } };
};

test('nonce is single-use', async () => {
  const { deps } = mk();
  const n = await issueNonce(deps, 'p1', 'r1');
  assert.equal(await consumeNonce(deps, 'p1', 'r1', n.value), true);
  assert.equal(await consumeNonce(deps, 'p1', 'r1', n.value), false);
});

test('concurrent consumers: exactly one wins', async () => {
  const { deps } = mk();
  const n = await issueNonce(deps, 'p1', 'r1');
  const r = await Promise.all([1, 2, 3, 4, 5].map(() => consumeNonce(deps, 'p1', 'r1', n.value)));
  assert.equal(r.filter(Boolean).length, 1);
});

test('nonce expires', async () => {
  const { deps, clock } = mk();
  const n = await issueNonce(deps, 'p1', 'r1');
  clock.t += 1000;
  assert.equal(await consumeNonce(deps, 'p1', 'r1', n.value), false);
});

test('nonce is bound to player and Rift, and a wrong try does not burn it', async () => {
  const { deps } = mk();
  const n = await issueNonce(deps, 'p1', 'r1');
  assert.equal(await consumeNonce(deps, 'p2', 'r1', n.value), false);
  assert.equal(await consumeNonce(deps, 'p1', 'r2', n.value), false);
  assert.equal(await consumeNonce(deps, 'p1', 'r1', 'unknown'), false);
  assert.equal(await consumeNonce(deps, 'p1', 'r1', n.value), true);
});

test('nonces are distinct and expiresAt is ISO', async () => {
  const { deps } = mk();
  const a = await issueNonce(deps, 'p1', 'r1');
  const b = await issueNonce(deps, 'p1', 'r1');
  assert.notEqual(a.value, b.value);
  assert.equal(a.expiresAt, new Date(1_001_000).toISOString());
});

test('fake attestation verifier: ok, nonce mismatch, forced failure', async () => {
  const att = { kind: 'placeholder', nonce: 'n1', token: null };
  assert.deepEqual(await createFakeVerifier().verify(att, 'n1'), { ok: true });
  assert.deepEqual(await createFakeVerifier().verify(att, 'n2'), { ok: false, reason: 'nonce_mismatch' });
  assert.deepEqual(await createFakeVerifier({ reason: 'bad_token' }).verify(att, 'n1'), { ok: false, reason: 'bad_token' });
});
