import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { generateSeed } from '../../scripts/perf/seed.ts';
import { buildLeaderboardIndex, percentile, queryRota, runBench } from '../../scripts/perf/bench.ts';

test('generateSeed is deterministic and preserves skewed household totals', () => {
  const cfg = { players: 5000, seed: 42, heavyCount: 3, heavySize: 100, soloShare: 0.2 };
  const a = generateSeed(cfg), b = generateSeed(cfg);
  assert.deepEqual(a.xp, b.xp);
  assert.deepEqual(a.householdId, b.householdId);
  assert.equal(a.householdOffsets[3] - a.householdOffsets[0], 300);
  let grouped = 0;
  for (let h = 0; h < a.householdCount; h++) {
    const size = a.householdOffsets[h + 1] - a.householdOffsets[h];
    assert.ok(h < 3 ? size === 100 : size >= 2 && size <= 6);
    grouped += size;
  }
  assert.equal(grouped + a.soloCount, cfg.players);
  assert.throws(() => generateSeed({ players: 10, heavyCount: 2, heavySize: 10 }), RangeError);
});

test('percentile and leaderboard index ordering are exact', () => {
  const xs = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.deepEqual([percentile(xs, 50), percentile(xs, 95), percentile(xs, 99)], [50, 95, 99]);
  assert.throws(() => percentile([], 95), RangeError);
  const { order, rankOf } = buildLeaderboardIndex(new Int32Array([10, 50, 50, 0]));
  assert.deepEqual([...order], [1, 2, 0, 3]);
  assert.deepEqual([rankOf[1], rankOf[3]], [0, 3]);
});

test('runBench measures leaderboard and rota percentiles and queryRota sorts by lowest effort', () => {
  const seed = generateSeed({ players: 3000, seed: 7, heavyCount: 2, heavySize: 50, soloShare: 0.25 });
  const rota = queryRota(seed, 0);
  assert.equal(rota.roster.length, 50);
  for (let i = 1; i < rota.roster.length; i++) assert.ok(seed.weeklyEffort[rota.roster[i - 1]] <= seed.weeklyEffort[rota.roster[i]]);
  const res = runBench(seed, { warmup: 5, iterations: 40 });
  for (const key of ['leaderboard_top50', 'leaderboard_around_me', 'rota_normal_household', 'rota_heavy_household']) {
    const q = res.queries[key];
    assert.ok(q.count === 40 && q.p50Ms >= 0 && q.p50Ms <= q.p95Ms && q.p95Ms <= q.p99Ms && q.p99Ms <= q.maxMs);
  }
});

test('docs/perf/baseline.md records 1M-player p95s, method and capacity plan', async () => {
  const md = await readFile(new URL('../../docs/perf/baseline.md', import.meta.url), 'utf8');
  for (const needle of ['1,000,000', 'p95', 'leaderboard_top50', 'rota_normal_household', 'rota_heavy_household', '## Method', '## Capacity plan']) {
    assert.ok(md.includes(needle), `baseline doc missing: ${needle}`);
  }
});
