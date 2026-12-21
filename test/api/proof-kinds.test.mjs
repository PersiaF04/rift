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
