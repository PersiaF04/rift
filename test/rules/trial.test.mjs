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

test('window and cooldown constants match the fixture and spec example (72h expiry -> retry at 96h)', async () => {
  const { TRIAL_WINDOW_MS, TRIAL_COOLDOWN_MS, retryAllowedAt, trialEligibility } = await import('../../packages/rules/src/index.ts');
  const { readFileSync } = await import('node:fs');
  const fx = JSON.parse(readFileSync(new URL('../../packages/rules/fixtures/progression.json', import.meta.url), 'utf8'));
  const flat = JSON.stringify(fx);
  assert.ok(flat.includes('"windowHours":72') || flat.includes('"windowHours": 72'));
  assert.equal(TRIAL_WINDOW_MS, 72 * 3600_000);
  assert.equal(TRIAL_COOLDOWN_MS, 24 * 3600_000);
  const expiredAt = TRIAL_WINDOW_MS;
  const until = retryAllowedAt(expiredAt);
  assert.equal(until, 96 * 3600_000);
  const base = { rank: 'E', totalXp: 509, openTrial: false, cooldownUntil: until };
  assert.deepEqual(trialEligibility({ ...base, now: until - 1 }), { eligible: false, reason: 'cooldown' });
  assert.deepEqual(trialEligibility({ ...base, now: until }), { eligible: true, reason: 'eligible' });
  // cooldown ranks below threshold/open-trial reasons
  assert.equal(trialEligibility({ ...base, totalXp: 499, now: 0 }).reason, 'below_threshold');
  assert.equal(trialEligibility({ ...base, openTrial: true, now: 0 }).reason, 'open_trial');
  // omitted cooldown stays backward compatible
  assert.equal(trialEligibility({ rank: 'E', totalXp: 509, openTrial: false }).reason, 'eligible');
});

test('matchTrialTask picks the lowest-position pending match and ignores approved', async () => {
  const { matchTrialTask } = await import('../../packages/rules/src/index.ts');
  const tasks = [
    { id: 'a', taskType: 'chore', effort: 2, status: 'approved' },
    { id: 'b', taskType: 'chore', effort: 2, status: 'pending' },
    { id: 'c', taskType: 'chore', effort: 2, status: 'pending' },
  ];
  assert.equal(matchTrialTask(tasks, { taskType: 'chore', effort: 2 }).id, 'b');
  assert.equal(matchTrialTask(tasks, { taskType: 'chore', effort: 3 }), null);
});
