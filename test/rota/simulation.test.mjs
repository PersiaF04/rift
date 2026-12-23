import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fairnessMetrics,
  formatFairnessReport,
  simulateHouse,
} from './simulation.mjs';

const MAX_DEVIATION_RATIO = 0.10;

test('seeded 5-person house over 4 weeks stays within 10% effort and prints fairness metric', (t) => {
  const result = simulateHouse({ seed: 42, weeks: 4, swapRate: 0.5 });
  const report = formatFairnessReport(result, MAX_DEVIATION_RATIO * 100);
  for (const line of report.split('\n')) t.diagnostic(line);

  assert.equal(result.memberCount, 5);
  assert.equal(result.weeks, 4);
  assert.equal(result.weeklyAssignments.length, 4);
  assert.equal(result.metrics.fairShare, result.weeklyFairShare * result.weeks);

  const summedLoads = Object.values(result.loads).reduce((s, v) => s + v, 0);
  assert.equal(summedLoads, result.totalEffort, 'total effort is conserved across all 4 weeks');
  assert.ok(
    result.metrics.maxDeviationRatio <= MAX_DEVIATION_RATIO,
    `max deviation ${result.metrics.maxDeviationPct.toFixed(2)}% exceeded 10%`,
  );
  assert.match(report, /maxDeviation=\d+\.\d{2}%/);
});

test('50 seeded 4-week simulations of the 5-person house all stay within 10% effort', (t) => {
  let worst = null;
  let sumMaxPct = 0;
  let totalSwaps = 0;

  for (let seed = 1; seed <= 50; seed++) {
    const res = simulateHouse({ seed, weeks: 4, swapRate: 0.5 });
    const summedLoads = Object.values(res.loads).reduce((s, v) => s + v, 0);
    assert.equal(summedLoads, res.totalEffort, `seed ${seed}: effort conserved`);
    assert.ok(
      res.metrics.maxDeviationRatio <= MAX_DEVIATION_RATIO,
      `seed ${seed}: max deviation ${res.metrics.maxDeviationPct.toFixed(2)}% exceeded 10%`,
    );
    sumMaxPct += res.metrics.maxDeviationPct;
    totalSwaps += res.swapsApplied;
    if (!worst || res.metrics.maxDeviationRatio > worst.metrics.maxDeviationRatio) {
      worst = res;
    }
  }

  t.diagnostic(
    `[rota-sim] 50-seed sweep (5 members, 4 weeks): meanMaxDeviation=${(sumMaxPct / 50).toFixed(2)}%, ` +
      `worstMaxDeviation=${worst.metrics.maxDeviationPct.toFixed(2)}% (seed=${worst.seed}, swaps=${totalSwaps})`,
  );
  assert.ok(totalSwaps > 0, 'sweep exercised swaps');
});

test('simulation is deterministic for a given seed and fairnessMetrics handles edge cases', () => {
  const a = simulateHouse({ seed: 2026, weeks: 4 });
  const b = simulateHouse({ seed: 2026, weeks: 4 });
  assert.deepEqual(a, b);

  const empty = fairnessMetrics({}, [], 0);
  assert.equal(empty.fairShare, 0);
  assert.equal(empty.maxDeviationRatio, 0);
  assert.equal(empty.spread, 0);

  const skewed = fairnessMetrics({ ali: 12, ben: 8 }, ['ali', 'ben'], 20);
  assert.equal(skewed.fairShare, 10);
  assert.equal(skewed.maxDeviationRatio, 0.2);
  assert.equal(skewed.spread, 4);
});
