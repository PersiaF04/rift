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

test('xpFor returns exact table values for every task type and effort level', () => {
  const expected = {
    chore: [10, 25, 50],
    study: [15, 35, 70],
    workout: [15, 35, 65],
    reading: [10, 30, 60],
    coding: [20, 45, 90],
  };

  assert.deepEqual(Object.keys(XP_TABLE).sort(), Object.keys(expected).sort());

  for (const [taskType, [e1, e2, e3]] of Object.entries(expected)) {
    assert.equal(xpFor(taskType, 1), e1, `${taskType} effort 1`);
    assert.equal(xpFor(taskType, 2), e2, `${taskType} effort 2`);
    assert.equal(xpFor(taskType, 3), e3, `${taskType} effort 3`);
  }
});
