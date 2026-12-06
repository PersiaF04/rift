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
