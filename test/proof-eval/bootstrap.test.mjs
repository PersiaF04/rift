import test from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapUpper95 } from '../../scripts/proof-eval/bootstrap.ts';
import { scoreTaskTypes } from '../../scripts/proof-eval/score.ts';

const ok = (costUsd) => ({ costUsd, verified: true });

test('same seed gives the same result; different seed may differ', () => {
  const rows = [ok(0.01), ok(0.03), { costUsd: 0.02, verified: false }, ok(0.02)];
  assert.equal(bootstrapUpper95(rows, 7, 500), bootstrapUpper95(rows, 7, 500));
});

test('a constant verified sample gives that constant', () => {
  const v = bootstrapUpper95([ok(0.05), ok(0.05), ok(0.05)], 1, 200);
  assert.ok(Math.abs(v - 0.05) < 1e-12);
});

test('empty or zero-approval samples give null', () => {
  assert.equal(bootstrapUpper95([], 1, 100), null);
  assert.equal(bootstrapUpper95([{ costUsd: 1, verified: false }], 1, 100), null);
});

test('spend on cheats and rejected rows counts in the numerator', () => {
  // 3 verified rows at 0.01 and 1 rejected row at 0.09: total 0.12 over 3 verified = 0.04.
  // Ignoring the unverified spend would give exactly 0.01 in every resample.
  const rows = [ok(0.01), ok(0.01), ok(0.01), { costUsd: 0.09, verified: false }];
  const v = bootstrapUpper95(rows, 3, 2000);
  assert.ok(v >= 0.04, `ucb ${v}`);
});

test('too few verified rows to bound the ratio gives null', () => {
  // One verified of two: ~25% of resamples have no verified row, so the UCB95 is +Infinity.
  assert.equal(bootstrapUpper95([ok(0.01), { costUsd: 0.99, verified: false }], 3, 2000), null);
});

test('scoreTaskTypes exposes costUpperUsd from qualifying rows only', () => {
  const fx = (id, label, scope) => ({
    id, taskType: 'chore', label, cheatKind: label === 'cheat' ? 'wrong-room' : null,
    consent: { consentId: id, grantedAt: '2026-12-01T00:00:00Z', scope }, before: 'b', after: 'a',
  });
  const ev = (fixture, verdict, costUsd) => ({ fixture, verdict, costUsd, provenanceSource: 'pipeline' });
  const s = scoreTaskTypes([
    ev(fx('g1', 'genuine', 'study'), 'approve', 0.02),
    ev(fx('g2', 'genuine', 'study'), 'approve', 0.02),
    ev(fx('x', 'genuine', 'synthetic'), 'approve', 50),
  ]);
  assert.ok(Math.abs(s.chore.costUpperUsd - 0.02) < 1e-12);
  assert.equal(s.errand?.costUpperUsd ?? null, null);
});
