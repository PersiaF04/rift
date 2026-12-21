// Production-sized skewed seed (1M players, heavy households) and p95 benchmark (E10.R2).

import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { createLeaderboard, type AwardRecord } from '../../services/realtime/src/leaderboard/leaderboard.ts';
import { createMemoryLeaderboardStore } from '../../services/realtime/src/leaderboard/memory-store.ts';

export interface BenchOptions {
  players?: number;
  heavyHouses?: number;
  heavySize?: number;
  houseSize?: number;
  queries?: number;
  seed?: number;
}
export interface LatencySummary { p50: number; p95: number; p99: number; }
export interface BenchResult {
  players: number;
  heavyHouses: number;
  queries: number;
  rebuildMs: number;
  householdHeavyMs: LatencySummary;
  householdRegularMs: LatencySummary;
  friendsMs: LatencySummary;
}

const WEEK_TS = '2026-12-21T12:00:00Z';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(4));
}

function summarize(samples: number[]): LatencySummary {
  samples.sort((a, b) => a - b);
  return { p50: percentile(samples, 50), p95: percentile(samples, 95), p99: percentile(samples, 99) };
}

export async function runLeaderboardBench(opts: BenchOptions = {}): Promise<BenchResult> {
  const players = opts.players ?? 1_000_000;
  const heavyHouses = opts.heavyHouses ?? 5;
  const heavySize = opts.heavySize ?? 100;
  const houseSize = opts.houseSize ?? 5;
  const queries = opts.queries ?? 500;
  const rng = mulberry32(opts.seed ?? 42);

  const heavyCutoff = Math.min(players, heavyHouses * heavySize);
  const regularCutoff = Math.min(players, heavyCutoff + Math.floor((players - heavyCutoff) * 0.5));
  const regularHouseCount = Math.max(1, Math.floor((regularCutoff - heavyCutoff) / houseSize));

  const lb = createLeaderboard(createMemoryLeaderboardStore());
  async function* seededAwards(): AsyncIterable<AwardRecord> {
    for (let i = 0; i < players; i++) {
      const householdId =
        i < heavyCutoff ? `h-heavy-${Math.floor(i / heavySize)}`
          : i < regularCutoff ? `h-reg-${Math.floor((i - heavyCutoff) / houseSize)}`
            : null;
      const xp = Math.floor(10 + 1000 * Math.pow(rng(), 4));
      yield { pos: i + 1, playerId: `p-${i}`, xp, occurredAt: WEEK_TS, householdId };
    }
  }

  const t0 = performance.now();
  await lb.rebuild({ readAwards: () => seededAwards() });
  const rebuildMs = Number((performance.now() - t0).toFixed(2));

  const heavySamples: number[] = [], regSamples: number[] = [], friendSamples: number[] = [];
  for (let q = 0; q < queries; q++) {
    const s1 = performance.now();
    await lb.household(`h-heavy-${q % heavyHouses}`, WEEK_TS, 50);
    heavySamples.push(performance.now() - s1);

    const s2 = performance.now();
    await lb.household(`h-reg-${q % regularHouseCount}`, WEEK_TS, 50);
    regSamples.push(performance.now() - s2);

    const friendIds = Array.from({ length: 50 }, () => `p-${Math.floor(rng() * players)}`);
    const s3 = performance.now();
    await lb.friends(`p-${q % players}`, friendIds, WEEK_TS, 50);
    friendSamples.push(performance.now() - s3);
  }

  return {
    players, heavyHouses, queries, rebuildMs,
    householdHeavyMs: summarize(heavySamples),
    householdRegularMs: summarize(regSamples),
    friendsMs: summarize(friendSamples),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runLeaderboardBench();
  console.log(JSON.stringify(result, null, 2));
}
