import test from 'node:test';
import assert from 'node:assert/strict';
import { RANK_THRESHOLDS, rankFloor, nextRank, xpToNextRank, trialEligibility, applyAward } from '../../packages/rules/src/index.ts';

const order = ['E', 'D', 'C', 'B', 'A', 'S'];

test('thresholds ascend and floors match', () => {
  order.forEach((r, i) => {
    assert.equal(rankFloor(r), RANK_THRESHOLDS[r]);
    if (i) assert.ok(RANK_THRESHOLDS[r] > RANK_THRESHOLDS[order[i - 1]]);
  });
});

test('nextRank walks E to S then stops', () => {
  assert.deepEqual(order.map(nextRank), ['D', 'C', 'B', 'A', 'S', null]);
});

test('trial eligibility at n-1, n, n+1 of every threshold', () => {
  for (let i = 0; i < 5; i++) {
    const n = RANK_THRESHOLDS[order[i + 1]];
    const at = (totalXp, openTrial = false) => trialEligibility({ rank: order[i], totalXp, openTrial });
    assert.deepEqual(at(n - 1), { eligible: false, reason: 'below_threshold' });
    assert.deepEqual(at(n), { eligible: true, reason: 'eligible' });
    assert.deepEqual(at(n + 1), { eligible: true, reason: 'eligible' });
    assert.deepEqual(at(n, true), { eligible: false, reason: 'open_trial' });
    assert.equal(xpToNextRank(order[i], n - 1), 1);
    assert.equal(xpToNextRank(order[i], n + 1), 0);
  }
});

test('S is the cap', () => {
  assert.deepEqual(trialEligibility({ rank: 'S', totalXp: 1e9, openTrial: false }), { eligible: false, reason: 'max_rank' });
  assert.equal(xpToNextRank('S', 0), 0);
});

test('applyAward adds XP but never promotes, ignores negatives', () => {
  assert.deepEqual(applyAward({ rank: 'E', totalXp: 10 }, 1e6), { rank: 'E', totalXp: 1000010 });
  assert.deepEqual(applyAward({ rank: 'E', totalXp: 10 }, -5), { rank: 'E', totalXp: 10 });
});
