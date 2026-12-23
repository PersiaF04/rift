import test from 'node:test';
import assert from 'node:assert/strict';
import { planWeek, applySwap, loadsAfter, fairShare } from '../../packages/rules/src/index.ts';

const chores = [{ id: 'bins', effort: 1 }, { id: 'bath', effort: 3 }, { id: 'dishes', effort: 2 }];

test('heaviest chore goes first to the least loaded member', () => {
  const p = planWeek({ members: ['a', 'b'], chores, loads: { a: 5, b: 0 }, weekIndex: 0 });
  assert.equal(p.bath, 'b');
  assert.equal(p.dishes, 'b'); // b at 3 still below a at 5
  assert.equal(p.bins, 'a'); // 5 vs 5 tie: week 0 rotation starts at a
});

test('ties rotate by weekIndex, ids sort, chore ties break by id', () => {
  const same = [{ id: 'x', effort: 2 }, { id: 'w', effort: 2 }];
  assert.deepEqual(planWeek({ members: ['b', 'a'], chores: same, loads: {}, weekIndex: 0 }), { w: 'a', x: 'b' });
  assert.deepEqual(planWeek({ members: ['b', 'a'], chores: same, loads: {}, weekIndex: 1 }), { w: 'b', x: 'a' });
  assert.deepEqual(planWeek({ members: ['b', 'a'], chores: same, loads: {}, weekIndex: -1 }), { w: 'b', x: 'a' });
});

test('deterministic and does not mutate inputs; no members gives nothing', () => {
  const loads = { a: 1 };
  const args = { members: ['a', 'b'], chores, loads, weekIndex: 3 };
  assert.deepEqual(planWeek(args), planWeek(args));
  assert.deepEqual(loads, { a: 1 });
  assert.deepEqual(planWeek({ members: [], chores, loads: {}, weekIndex: 0 }), {});
});

test('loadsAfter and carry-over across weeks', () => {
  let loads = {};
  for (let w = 0; w < 2; w++) loads = loadsAfter(loads, chores, planWeek({ members: ['a', 'b'], chores, loads, weekIndex: w }));
  assert.equal(loads.a + loads.b, 12);
  assert.equal(loads.a, 6);
  assert.equal(fairShare(2, chores) * 2, 6);
  assert.equal(fairShare(0, chores), 0);
});

test('swaps: valid exchange conserves total effort; invalid ones are refused', () => {
  const asg = { bath: 'a', dishes: 'b', bins: 'b' };
  const r = applySwap(asg, 'bath', 'dishes');
  assert.deepEqual(r, { ok: true, assignments: { bath: 'b', dishes: 'a', bins: 'b' } });
  assert.equal(asg.bath, 'a');
  const total = (m) => Object.values(m).reduce((s, v) => s + v, 0);
  assert.equal(total(loadsAfter({}, chores, r.assignments)), total(loadsAfter({}, chores, asg)));
  assert.deepEqual(applySwap(asg, 'bath', 'bath'), { ok: false, reason: 'same_chore' });
  assert.deepEqual(applySwap(asg, 'bath', 'nope'), { ok: false, reason: 'unknown_chore' });
  assert.deepEqual(applySwap(asg, 'dishes', 'bins'), { ok: false, reason: 'same_member' });
});

test('loadsAfter adds nothing for a chore the plan left unassigned, and keeps prior loads', () => {
  const chores = [{ id: 'dishes', effort: 2 }, { id: 'bins', effort: 1 }];
  assert.deepEqual(loadsAfter({ a: 3, b: 1 }, chores, { dishes: 'b' }), { a: 3, b: 3 });
});
