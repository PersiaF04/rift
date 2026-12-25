import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flagMutualRubberStamping, DEFAULT_RUBBER_STAMP } from '../../packages/rules/src/index.ts';

const DAY = 24 * 3600_000;
const NOW = 100 * DAY;
const v = (reviewerId, submitterId, outcome = 'confirmed', at = NOW - DAY) => ({ reviewerId, submitterId, outcome, at });
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const mutual = (a, b, n) => [...times(n, () => v(a, b)), ...times(n, () => v(b, a))];

test('flags a pair that confirmed each other minEachWay times with no dissent', () => {
  assert.deepEqual(flagMutualRubberStamping(mutual('bo', 'al', 5), NOW), [
    { a: 'al', b: 'bo', aConfirmedB: 5, bConfirmedA: 5, dissent: 0 },
  ]);
});

test('one-way approvals and pairs under the threshold are not flagged', () => {
  assert.deepEqual(flagMutualRubberStamping(times(20, () => v('al', 'bo')), NOW), []);
  assert.deepEqual(flagMutualRubberStamping([...times(5, () => v('al', 'bo')), ...times(4, () => v('bo', 'al'))], NOW), []);
});

test('enough questioned or rejected verdicts between the pair keeps it clear', () => {
  const base = mutual('al', 'bo', 5);
  assert.deepEqual(flagMutualRubberStamping([...base, v('al', 'bo', 'questioned'), v('bo', 'al', 'rejected')], NOW), []);
  const [flag] = flagMutualRubberStamping([...base, v('al', 'bo', 'questioned')], NOW);
  assert.equal(flag.dissent, 1); // 1/11 < 10%: still flagged
});

test('only verdicts inside (now - window, now] count; self-verdicts are ignored', () => {
  const old = mutual('al', 'bo', 5).map((x) => ({ ...x, at: NOW - DEFAULT_RUBBER_STAMP.windowMs }));
  const future = mutual('al', 'bo', 5).map((x) => ({ ...x, at: NOW + 1 }));
  assert.deepEqual(flagMutualRubberStamping([...old, ...future, ...times(10, () => v('al', 'al'))], NOW), []);
  const edge = mutual('al', 'bo', 5).map((x) => ({ ...x, at: NOW }));
  assert.equal(flagMutualRubberStamping(edge, NOW).length, 1);
});

test('flags are sorted by mutual confirmations, then ids, and other pairs are separate', () => {
  const flags = flagMutualRubberStamping([...mutual('cy', 'di', 5), ...mutual('al', 'bo', 6), ...mutual('al', 'cy', 5), v('al', 'di')], NOW);
  assert.deepEqual(flags.map((f) => `${f.a}:${f.b}`), ['al:bo', 'al:cy', 'cy:di']);
  const tied = flagMutualRubberStamping([...mutual('al', 'cy', 5), ...mutual('al', 'bo', 5)], NOW);
  assert.deepEqual(tied.map((f) => `${f.a}:${f.b}`), ['al:bo', 'al:cy']);
  for (const order of [['al', 'bo', 'cy', 'di'], ['cy', 'di', 'al', 'bo']]) {
    const pairs = flagMutualRubberStamping([...mutual(order[0], order[1], 5), ...mutual(order[2], order[3], 5)], NOW);
    assert.deepEqual(pairs.map((f) => f.a), ['al', 'cy']);
  }
});

test('custom options apply and invalid options throw', () => {
  const opts = { windowMs: 2 * DAY, minEachWay: 2, minDissentShare: 0.5 };
  assert.equal(flagMutualRubberStamping([...mutual('al', 'bo', 2), v('al', 'bo', 'questioned')], NOW, opts).length, 1);
  for (const bad of [{ minEachWay: 0 }, { windowMs: 0 }, { minDissentShare: 1.5 }, { minDissentShare: Number.NaN }]) {
    assert.throws(() => flagMutualRubberStamping([], NOW, { ...DEFAULT_RUBBER_STAMP, ...bad }), RangeError);
  }
});
