import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROOF_STRENGTH_FACTOR,
  strengthFactorFor,
  effectiveXpForKind,
  validateNonCameraSubmission,
} from '../../services/api/src/modules/proof/index.ts';

const base = { idempotencyKey: 'idem-1', playerId: 'p1', riftId: 'r1' };

test('strength factors match E3.R2 hierarchy and effectiveXpForKind rounds down', () => {
  assert.deepEqual(PROOF_STRENGTH_FACTOR, { linked_service: 0.9, recall: 0.7, housemate: 0.6 });
  assert.equal(strengthFactorFor('linked_service'), 0.9);
  assert.equal(strengthFactorFor('recall'), 0.7);
  assert.equal(strengthFactorFor('housemate'), 0.6);
  assert.equal(effectiveXpForKind(45, 'linked_service'), 40);
  assert.equal(effectiveXpForKind(30, 'recall'), 21);
  assert.equal(effectiveXpForKind(25, 'housemate'), 15);
  assert.equal(effectiveXpForKind(11, 'housemate'), 6);
  assert.equal(effectiveXpForKind(-10, 'recall'), 0);
});

test('validates linked_service contract', () => {
  const ok = validateNonCameraSubmission({
    ...base,
    proof: { kind: 'linked_service', provider: 'github', externalEventId: 'gh-commit-9', occurredAt: '2026-12-21T10:00:00Z' },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.proof.kind, 'linked_service');

  assert.equal(validateNonCameraSubmission({ ...base, proof: { kind: 'linked_service', provider: 'leetcode', externalEventId: 'x', occurredAt: '2026-12-21T10:00:00Z' } }).ok, false);
  assert.equal(validateNonCameraSubmission({ ...base, proof: { kind: 'linked_service', provider: 'github', externalEventId: '', occurredAt: '2026-12-21T10:00:00Z' } }).ok, false);
  assert.equal(validateNonCameraSubmission({ ...base, proof: { kind: 'linked_service', provider: 'github', externalEventId: 'x', occurredAt: 'not-a-date' } }).ok, false);
});

test('validates housemate tap contract and rejects self-confirmation', () => {
  const ok = validateNonCameraSubmission({
    ...base,
    proof: { kind: 'housemate', householdId: 'h1', confirmerId: 'p2', tappedAt: '2026-12-21T10:00:00Z', note: 'sparkling' },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.proof.kind, 'housemate');

  const self = validateNonCameraSubmission({
    ...base,
    proof: { kind: 'housemate', householdId: 'h1', confirmerId: 'p1', tappedAt: '2026-12-21T10:00:00Z' },
  });
  assert.equal(self.ok, false);
  assert.match(self.error, /differ/);
});

test('validates spoken Recall contract', () => {
  const ok = validateNonCameraSubmission({
    ...base,
    proof: { kind: 'recall', audioRef: 'audio://rec-1', transcript: 'Chapter 3 covers isolation levels.', promptsAnswered: 2, durationSeconds: 28 },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.proof.kind, 'recall');

  assert.equal(validateNonCameraSubmission({ ...base, proof: { kind: 'recall', audioRef: 'a', transcript: 't', promptsAnswered: 1, durationSeconds: 10 } }).ok, false);
  assert.equal(validateNonCameraSubmission({ ...base, proof: { kind: 'recall', audioRef: 'a', transcript: 't', promptsAnswered: 2, durationSeconds: 0 } }).ok, false);
});

test('rejects missing envelope fields and camera or unknown kinds', () => {
  const proof = { kind: 'recall', audioRef: 'a', transcript: 't', promptsAnswered: 2, durationSeconds: 10 };
  assert.equal(validateNonCameraSubmission(null).ok, false);
  assert.equal(validateNonCameraSubmission({ ...base, idempotencyKey: ' ', proof }).ok, false);
  assert.equal(validateNonCameraSubmission({ ...base, playerId: '', proof }).ok, false);
  assert.equal(validateNonCameraSubmission({ ...base, riftId: '', proof }).ok, false);
  assert.equal(validateNonCameraSubmission({ ...base, proof: { kind: 'camera' } }).ok, false);
});

test('each invalid proof field gets its own error, and optional fields pass through only when set', () => {
  const at = '2026-12-21T10:00:00Z';
  const link = { kind: 'linked_service', provider: 'csv_import', externalEventId: 'row-4', occurredAt: at };
  const mate = { kind: 'housemate', householdId: 'h1', confirmerId: 'p2', tappedAt: at };
  const recall = { kind: 'recall', audioRef: 'a', transcript: 't', promptsAnswered: 2, durationSeconds: 10 };
  const error = (proof) => validateNonCameraSubmission({ ...base, proof }).error;
  assert.equal(error({ ...link, referenceUrl: ' ' }), 'referenceUrl must be non-empty when set');
  assert.equal(error({ ...mate, householdId: '' }), 'householdId is required');
  assert.equal(error({ ...mate, confirmerId: undefined }), 'confirmerId is required');
  assert.equal(error({ ...mate, tappedAt: 'soon' }), 'tappedAt must be a valid ISO timestamp');
  assert.equal(error({ ...mate, note: 5 }), 'note must be a string');
  assert.equal(error({ ...recall, audioRef: '' }), 'audioRef is required');
  assert.equal(error({ ...recall, transcript: ' ' }), 'transcript is required');
  assert.equal(error({ ...recall, promptsAnswered: 2.5 }), 'promptsAnswered must be an integer >= 2');
  assert.equal(error({ ...recall, promptsAnswered: '3' }), 'promptsAnswered must be an integer >= 2');
  assert.equal(error({ ...recall, durationSeconds: Infinity }), 'durationSeconds must be > 0');
  assert.equal(error({ kind: 'mystery' }), 'unsupported non-camera proof kind');
  const proofOf = (proof) => validateNonCameraSubmission({ ...base, proof }).value.proof;
  assert.deepEqual(proofOf(link), link);
  assert.deepEqual(proofOf({ ...link, referenceUrl: 'https://x.test/4', extra: 1 }), { ...link, referenceUrl: 'https://x.test/4' });
  assert.deepEqual(proofOf({ ...mate, note: '' }), { ...mate, note: '' });
  assert.deepEqual(proofOf({ ...recall, promptsAnswered: 3, extra: 1 }), { ...recall, promptsAnswered: 3 });
});
