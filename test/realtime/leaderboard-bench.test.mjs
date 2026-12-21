import test from 'node:test';
import assert from 'node:assert/strict';
import { percentile, runLeaderboardBench } from '../../scripts/perf/leaderboard-bench.ts';

test('percentile computes nearest-rank p50, p95 and p99', () => {
  const vals = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentile(vals, 50), 50);
  assert.equal(percentile(vals, 95), 95);
  assert.equal(percentile(vals, 99), 99);
  assert.equal(percentile([], 95), 0);
});

test('skewed leaderboard benchmark runs deterministically and records p95 latencies', async () => {
  const res = await runLeaderboardBench({ players: 2_000, heavyHouses: 2, heavySize: 40, queries: 20, seed: 7 });
  assert.equal(res.players, 2_000);
  assert.equal(res.heavyHouses, 2);
  assert.equal(res.queries, 20);
  assert.ok(res.rebuildMs >= 0);
  for (const s of [res.householdHeavyMs, res.householdRegularMs, res.friendsMs]) {
    assert.ok(s.p50 >= 0 && s.p50 <= s.p95 && s.p95 <= s.p99);
  }
});
