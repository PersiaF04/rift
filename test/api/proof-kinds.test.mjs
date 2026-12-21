import test from 'node:test';
import assert from 'node:assert/strict';
import { PROOF_STRENGTH, strengthFor, strengthXp, createMemoryNonCameraProofStore, submitNonCameraProof } from '../../services/api/src/modules/proof/kinds.ts';

const mk = () => {
  let n = 0;
  const mem = createMemoryNonCameraProofStore();
  return { ...mem, deps: { store: mem.store, now: () => 1_700_000_000_000, newId: () => `proof-${++n}` } };
};
const linked = { kind: 'linked_service', riftId: 'r-code', provider: 'github', externalEventId: 'sha-abc123', occurredAt: '2026-12-21T12:00:00Z' };
const housemate = { kind: 'housemate', riftId: 'r-sink', householdId: 'h-1', witnessPlayerId: 'p-2' };
const recall = { kind: 'recall', riftId: 'r-book', subjectId: 'book-1:ch-3', answers: [{ questionId: 'q1', transcript: 'Left at dawn.' }, { questionId: 'q2', transcript: 'Key behind clock.' }] };

test('all three non-camera proof kinds accept valid contracts with server strength factors', async () => {
  const { deps, outbox } = mk();
  assert.deepEqual(await submitNonCameraProof(deps, 'p-1', 'k-1', linked),
    { ok: true, receipt: { proofId: 'proof-1', kind: 'linked_service', strengthFactor: 0.9, status: 'pending_verification' } });
  assert.deepEqual(await submitNonCameraProof(deps, 'p-1', 'k-2', housemate),
    { ok: true, receipt: { proofId: 'proof-2', kind: 'housemate', strengthFactor: 0.6, status: 'awaiting_confirmation' } });
  assert.deepEqual(await submitNonCameraProof(deps, 'p-1', 'k-3', recall),
    { ok: true, receipt: { proofId: 'proof-3', kind: 'recall', strengthFactor: 0.7, status: 'pending_verification' } });
  assert.deepEqual(outbox.map((e) => e.topic), ['proof.linked_service.submitted', 'proof.housemate.submitted', 'proof.recall.submitted']);
  assert.equal(strengthFor('linked_service'), PROOF_STRENGTH.linked_service);
  assert.equal(strengthXp(25, 'housemate'), 15);
  assert.equal(strengthXp(33, 'recall'), 23);
});

test('idempotency key returns the first receipt on sequential and concurrent retries', async () => {
  const { deps, records, outbox } = mk();
  const batch = await Promise.all([1, 2, 3, 4].map(() => submitNonCameraProof(deps, 'p-1', 'same-key', linked)));
  const retry = await submitNonCameraProof(deps, 'p-1', 'same-key', linked);
  for (const res of [...batch, retry]) {
    assert.deepEqual(res, { ok: true, receipt: { proofId: 'proof-1', kind: 'linked_service', strengthFactor: 0.9, status: 'pending_verification' } });
  }
  assert.equal(records.size, 1);
  assert.equal(outbox.length, 1);
});

test('different players may reuse the same idempotency key independently', async () => {
  const { deps, records } = mk();
  const a = await submitNonCameraProof(deps, 'p-1', 'shared-key', housemate);
  const b = await submitNonCameraProof(deps, 'p-2', 'shared-key', { ...housemate, witnessPlayerId: 'p-1' });
  assert.equal(a.ok && b.ok, true);
  assert.notEqual(a.ok && a.receipt.proofId, b.ok && b.receipt.proofId);
  assert.equal(records.size, 2);
});

test('contract validation rejects malformed inputs and self-witnessing', async () => {
  const { deps, records } = mk();
  const cases = [
    ['', linked], ['k1', { ...linked, provider: 'unknown' }], ['k2', { ...linked, occurredAt: 'bad' }],
    ['k3', { ...housemate, witnessPlayerId: 'p-1' }], ['k4', { ...recall, answers: [recall.answers[0]] }],
    ['k5', { ...recall, answers: [recall.answers[0], recall.answers[0]] }],
  ];
  const reasons = [];
  for (const [k, input] of cases) {
    const r = await submitNonCameraProof(deps, 'p-1', k, input);
    reasons.push(!r.ok && r.error.kind === 'invalid_contract' ? r.error.reason : null);
  }
  assert.deepEqual(reasons, [
    'missing_idempotency_key', 'invalid_provider', 'invalid_timestamp',
    'self_witness_forbidden', 'recall_requires_two_answers', 'duplicate_recall_question',
  ]);
  assert.equal(records.size, 0);
});

test('anti-replay rejects duplicate external events and repeated recall subjects', async () => {
  const { deps } = mk();
  assert.equal((await submitNonCameraProof(deps, 'p-1', 'k1', linked)).ok, true);
  assert.deepEqual(await submitNonCameraProof(deps, 'p-2', 'k2', linked), { ok: false, error: { kind: 'duplicate_external_event' } });
  assert.equal((await submitNonCameraProof(deps, 'p-1', 'k3', recall)).ok, true);
  assert.deepEqual(await submitNonCameraProof(deps, 'p-1', 'k4', recall), { ok: false, error: { kind: 'duplicate_subject' } });
});
