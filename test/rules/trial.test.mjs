import test from 'node:test';
import assert from 'node:assert/strict';
import { TRIAL_SETS, trialSetFor, evaluateTrial, applyTrialPass } from '../../packages/rules/src/index.ts';

const targets = ['D', 'C', 'B', 'A', 'S'];

test('every rank gate has a mixed trial set with ascending total effort', () => {
  let prevEffort = 0;
  for (const r of targets) {
    const set = trialSetFor(r);
    assert.deepEqual(set, TRIAL_SETS[r]);
    const types = new Set(set.map((t) => t.taskType));
    assert.ok(types.size >= 2, `rank ${r} trial must be mixed`);
    const totalEffort = set.reduce((sum, t) => sum + t.effort, 0);
    assert.ok(totalEffort > prevEffort, `rank ${r} effort (${totalEffort}) must exceed ${prevEffort}`);
    prevEffort = totalEffort;
  }
});

test('evaluateTrial: open until all approved, passed when all approved, expired at deadline', () => {
  const mk = (statuses) =>
    statuses.map((status, i) => ({ id: `t${i}`, taskType: i === 0 ? 'chore' : 'study', effort: 2, status }));

  assert.equal(evaluateTrial(mk(['pending', 'pending']), 1000, 500), 'open');
  assert.equal(evaluateTrial(mk(['approved', 'pending']), 1000, 999), 'open');
  assert.equal(evaluateTrial(mk(['approved', 'pending']), 1000, 1000), 'expired');
  assert.equal(evaluateTrial(mk(['approved', 'approved']), 1000, 999), 'passed');
  assert.equal(evaluateTrial(mk(['approved', 'approved']), 1000, 1000), 'expired');
  assert.equal(evaluateTrial([], 1000, 500), 'open');
  assert.equal(evaluateTrial([], 1000, 1000), 'expired');
});

test('applyTrialPass promotes only by one rank step and preserves XP', () => {
  assert.deepEqual(applyTrialPass({ rank: 'E', totalXp: 520 }, 'D'), { rank: 'D', totalXp: 520 });
  assert.deepEqual(applyTrialPass({ rank: 'A', totalXp: 25000 }, 'S'), { rank: 'S', totalXp: 25000 });
  // Cannot skip, stay same, demote, or exceed S
  assert.deepEqual(applyTrialPass({ rank: 'E', totalXp: 99999 }, 'C'), { rank: 'E', totalXp: 99999 });
  assert.deepEqual(applyTrialPass({ rank: 'D', totalXp: 1500 }, 'D'), { rank: 'D', totalXp: 1500 });
  assert.deepEqual(applyTrialPass({ rank: 'D', totalXp: 1500 }, 'E'), { rank: 'D', totalXp: 1500 });
  assert.deepEqual(applyTrialPass({ rank: 'S', totalXp: 30000 }, 'S'), { rank: 'S', totalXp: 30000 });
});
