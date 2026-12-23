import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryProofIntakeStore, submitNonCameraProof } from '../../services/api/src/modules/proof/index.ts';

const mk = () => {
  let n = 0;
  return { store: createMemoryProofIntakeStore(), now: () => 1_700_000_000_000, id: () => `prf_${++n}` };
};

const linked = (key = 'k-linked', eventId = 'gh-1') => ({
  idempotencyKey: key, playerId: 'p1', riftId: 'r1',
  proof: { kind: 'linked_service', provider: 'github', externalEventId: eventId, occurredAt: '2026-12-21T10:00:00Z' },
});
const housemate = (key = 'k-house', playerId = 'p1') => ({
  idempotencyKey: key, playerId, riftId: 'r2',
  proof: { kind: 'housemate', householdId: 'h1', confirmerId: 'p9', tappedAt: '2026-12-21T10:05:00Z' },
});
const recall = (key = 'k-recall') => ({
  idempotencyKey: key, playerId: 'p1', riftId: 'r3',
  proof: { kind: 'recall', audioRef: 'audio://1', transcript: 'Two phase commit vs consensus.', promptsAnswered: 2, durationSeconds: 24 },
});

test('accepts all three non-camera kinds with the right XP strength factor', async () => {
  const deps = mk();
  const a = await submitNonCameraProof(deps, linked());
  const b = await submitNonCameraProof(deps, housemate());
  const c = await submitNonCameraProof(deps, recall());
  assert.deepEqual(a, { ok: true, replayed: false, receipt: { proofId: 'prf_1', kind: 'linked_service', status: 'pending_verification', strengthFactor: 0.9 } });
  assert.deepEqual(b, { ok: true, replayed: false, receipt: { proofId: 'prf_2', kind: 'housemate', status: 'pending_verification', strengthFactor: 0.6 } });
  assert.deepEqual(c, { ok: true, replayed: false, receipt: { proofId: 'prf_3', kind: 'recall', status: 'pending_verification', strengthFactor: 0.7 } });
});

test('idempotency key: retry returns the original receipt without creating a second proof', async () => {
  const deps = mk();
  const first = await submitNonCameraProof(deps, recall('idem-retry'));
  const retry = await submitNonCameraProof(deps, recall('idem-retry'));
  assert.equal(first.ok, true);
  assert.equal(retry.ok, true);
  assert.equal(first.replayed, false);
  assert.equal(retry.replayed, true);
  assert.deepEqual(retry.receipt, first.receipt);
});

test('idempotency key: reusing a key with a different payload conflicts', async () => {
  const deps = mk();
  await submitNonCameraProof(deps, recall('idem-reuse'));
  const conflict = await submitNonCameraProof(deps, housemate('idem-reuse'));
  assert.deepEqual(conflict, { ok: false, code: 'conflict', message: 'idempotency_key_payload_mismatch' });
});

test('idempotency key is scoped per player', async () => {
  const deps = mk();
  const a = await submitNonCameraProof(deps, housemate('shared-key', 'p1'));
  const b = await submitNonCameraProof(deps, housemate('shared-key', 'p2'));
  assert.equal(a.ok && b.ok, true);
  assert.notEqual(a.receipt.proofId, b.receipt.proofId);
});

test('concurrent retries with the same idempotency key create once and replay the rest', async () => {
  const deps = mk();
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => submitNonCameraProof(deps, linked('race-key', 'gh-race'))));
  assert.equal(results.filter((r) => r.ok && !r.replayed).length, 1);
  assert.equal(results.filter((r) => r.ok && r.replayed).length, 4);
  assert.equal(new Set(results.map((r) => r.ok && r.receipt.proofId)).size, 1);
});

test('linked_service external event cannot be replayed under a new idempotency key', async () => {
  const deps = mk();
  const first = await submitNonCameraProof(deps, linked('k1', 'gh-dup'));
  const replay = await submitNonCameraProof(deps, linked('k2', 'gh-dup'));
  assert.equal(first.ok, true);
  assert.deepEqual(replay, { ok: false, code: 'conflict', message: 'external_event_replayed' });
});

test('invalid submission fails with code invalid', async () => {
  const res = await submitNonCameraProof(mk(), { idempotencyKey: '', playerId: 'p1', riftId: 'r1', proof: { kind: 'recall' } });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'invalid');
});
