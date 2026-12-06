import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreProof, payXp, PROOF_CONFIG } from '../../packages/rules/src/index.ts';

const open = { passed: () => true };
const closed = { passed: () => false };
const base = { onDevice: 0.9, attestation: 'valid', kind: 'camera', taskType: 'chore', gate: open };
const run = (o) => scoreProof({ ...base, ...o });
const check = (o, verdict, multiplier) => {
  const r = run(o);
  assert.equal(r.verdict, verdict, JSON.stringify(o));
  assert.equal(r.multiplier, multiplier, JSON.stringify(o));
  assert.ok(r.reasons.length > 0);
};
const C = PROOF_CONFIG.confirmedMultiplier;

test('attestation: unavailable pends, invalid needs a housemate', () => {
  check({ attestation: 'unavailable' }, 'pending', 0);
  check({ attestation: 'invalid' }, 'needs_confirmation', C);
  check({ attestation: 'invalid', witness: true }, 'approved', C);
});

test('non-camera kinds', () => {
  check({ kind: 'linked_service' }, 'approved', PROOF_CONFIG.linkedServiceMultiplier);
  check({ kind: 'recall' }, 'approved', PROOF_CONFIG.recallMultiplier);
  check({ kind: 'housemate' }, 'needs_confirmation', C);
  check({ kind: 'housemate', witness: true }, 'approved', C);
});

test('camera: vendor error pends, never rejects', () => {
  check({ model: 'error' }, 'pending', 0);
  check({ model: 'error', onDevice: 0 }, 'pending', 0);
});

test('camera: model rejection', () => {
  check({ model: 'reject', onDevice: 0.1 }, 'rejected', 0);
  check({ model: 'reject', onDevice: 0.1, witness: true }, 'approved', C);
  check({ model: 'reject', onDevice: 0.5 }, 'needs_confirmation', C);
});

test('camera: on-device confidence without a model verdict', () => {
  check({ onDevice: 0.8 }, 'approved', 1);
  check({ onDevice: 0.79 }, 'needs_confirmation', C);
  check({ onDevice: 0.1 }, 'needs_confirmation', C); // failing alone never rejects
  check({ onDevice: 0.5, witness: true }, 'approved', C);
  check({ onDevice: 0.5, model: 'approve' }, 'approved', 1); // model rescues an unsure frame
});

test('camera pays full XP only when the gate passed for the task type', () => {
  check({ gate: closed }, 'needs_confirmation', C);
  check({ gate: closed, witness: true }, 'approved', C);
  const seen = [];
  scoreProof({ ...base, taskType: 'study', gate: { passed: (t) => (seen.push(t), true) } });
  assert.deepEqual(seen, ['study']);
});

test('payXp rounds down', () => {
  assert.equal(payXp(25, run({})), 25);
  assert.equal(payXp(25, run({ gate: closed, witness: true })), 15);
  assert.equal(payXp(11, run({ gate: closed, witness: true })), 6);
  assert.equal(payXp(50, run({ model: 'error' })), 0);
});

test('no XP before housemate confirmation', () => {
  assert.equal(payXp(25, run({ gate: closed })), 0);
  assert.equal(payXp(25, run({ kind: 'housemate' })), 0);
  assert.equal(payXp(25, run({ kind: 'housemate', witness: true })), 15);
});

test('closed gate: model rejection goes to confirmation, never rejected', () => {
  check({ gate: closed, model: 'reject', onDevice: 0.1 }, 'needs_confirmation', C);
  check({ gate: closed, model: 'reject', onDevice: 0.1, witness: true }, 'approved', C);
  check({ gate: closed, model: 'error' }, 'pending', 0);
});
