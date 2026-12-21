import test from 'node:test';
import assert from 'node:assert/strict';
import { COOP_ISOLATION, computeShares } from '../../services/api/src/modules/social/index.ts';

test('COOP_ISOLATION names SERIALIZABLE', () => {
  assert.equal(COOP_ISOLATION, 'SERIALIZABLE');
});

test('computeShares always sums to 100% and totalXp across uneven splits', () => {
  const cases = [
    [[{ playerId: 'a', units: 1 }], 50],
    [[{ playerId: 'a', units: 1 }, { playerId: 'b', units: 1 }, { playerId: 'c', units: 1 }], 100],
    [[{ playerId: 'a', units: 2 }, { playerId: 'b', units: 3 }, { playerId: 'c', units: 2 }, { playerId: 'a', units: 1 }], 75],
    [Array.from({ length: 7 }, (_, i) => ({ playerId: `p${i + 1}`, units: 1 })), 50],
    [[{ playerId: 'lead', units: 99 }, { playerId: 'helper', units: 1 }], 33],
  ];
  for (const [contribs, totalXp] of cases) {
    const shares = computeShares(contribs, totalXp);
    assert.equal(shares.reduce((a, s) => a + s.sharePercent, 0), 100);
    assert.equal(shares.reduce((a, s) => a + s.xp, 0), totalXp);
    assert.ok(shares.every((s) => Number.isInteger(s.sharePercent) && s.sharePercent >= 0));
  }
  assert.deepEqual(computeShares([], 50), []);
});

test('computeShares aggregates repeated contributions and breaks ties deterministically', () => {
  const shares = computeShares(
    [
      { playerId: 'sam', units: 1 },
      { playerId: 'alex', units: 1 },
      { playerId: 'alex', units: 1 },
    ],
    90,
  );
  assert.deepEqual(shares, [
    { playerId: 'alex', units: 2, sharePercent: 67, xp: 60 },
    { playerId: 'sam', units: 1, sharePercent: 33, xp: 30 },
  ]);
});

test('computeShares rejects non-positive or non-integer totalXp and units', () => {
  assert.throws(() => computeShares([], 0), RangeError);
  assert.throws(() => computeShares([], 12.5), RangeError);
  assert.throws(() => computeShares([{ playerId: 'a', units: 0 }], 50), RangeError);
  assert.throws(() => computeShares([{ playerId: 'a', units: -2 }], 50), RangeError);
  assert.throws(() => computeShares([{ playerId: 'a', units: 1.5 }], 50), RangeError);
});
