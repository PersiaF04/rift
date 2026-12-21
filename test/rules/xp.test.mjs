import test from 'node:test';
import assert from 'node:assert/strict';
import { XP_TABLE, xpFor } from '../../packages/rules/src/index.ts';

test('every task type x effort has positive XP, rising with effort', () => {
  for (const type of Object.keys(XP_TABLE)) {
    const v = [1, 2, 3].map((e) => xpFor(type, e));
    assert.ok(v.every((x) => x > 0), type);
    assert.ok(v[0] < v[1] && v[1] < v[2], type);
  }
});

test('xpFor returns the exact table value for every task type and effort', () => {
  const expected = {
    chore: [10, 25, 50],
    study: [15, 35, 70],
    workout: [15, 35, 65],
    reading: [10, 30, 60],
    coding: [20, 45, 90],
  };

  assert.deepEqual(Object.keys(XP_TABLE).sort(), Object.keys(expected).sort());

  for (const [taskType, [effort1, effort2, effort3]] of Object.entries(expected)) {
    assert.equal(xpFor(taskType, 1), effort1, `${taskType} effort 1`);
    assert.equal(xpFor(taskType, 2), effort2, `${taskType} effort 2`);
    assert.equal(xpFor(taskType, 3), effort3, `${taskType} effort 3`);
  }
});
