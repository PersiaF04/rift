// Leaderboard and rota p95 benchmark over the skewed seed (E17.R4, #96).
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { createRng, generateSeed } from './seed.ts';
import type { PerfSeed } from './seed.ts';

export interface LatencyStats { count: number; p50Ms: number; p95Ms: number; p99Ms: number; maxMs: number }
export interface BenchResult {
  players: number; households: number; heavyHouseholds: number; soloPlayers: number;
  indexBuildMs: number; queries: Record<string, LatencyStats>;
}

export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0 || p <= 0 || p > 100) throw new RangeError('invalid percentile input');
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

export function buildLeaderboardIndex(xp: Int32Array): { order: Int32Array; rankOf: Int32Array } {
  let maxXp = 0;
  for (let i = 0; i < xp.length; i++) if (xp[i] > maxXp) maxXp = xp[i];
  const counts = new Int32Array(maxXp + 1), offsets = new Int32Array(maxXp + 1);
  for (let i = 0; i < xp.length; i++) counts[xp[i]]++;
  for (let v = maxXp, acc = 0; v >= 0; v--) { offsets[v] = acc; acc += counts[v]; }
  const order = new Int32Array(xp.length), rankOf = new Int32Array(xp.length);
  for (let id = 0; id < xp.length; id++) { const pos = offsets[xp[id]]++; order[pos] = id; rankOf[id] = pos; }
  return { order, rankOf };
}

function measure(fn: (i: number) => unknown, warmup: number, iterations: number): LatencyStats {
  for (let i = 0; i < warmup; i++) fn(i);
  const samples = new Array<number>(iterations);
  for (let i = 0; i < iterations; i++) { const t0 = process.hrtime.bigint(); fn(i); samples[i] = Number(process.hrtime.bigint() - t0) / 1e6; }
  samples.sort((a, b) => a - b);
  return { count: iterations, p50Ms: percentile(samples, 50), p95Ms: percentile(samples, 95), p99Ms: percentile(samples, 99), maxMs: samples[iterations - 1] };
}

export function queryRota(seed: PerfSeed, h: number): { nextTurn: number; totalEffort: number; roster: number[] } {
  const start = seed.householdOffsets[h], end = seed.householdOffsets[h + 1];
  const roster = new Array<number>(end - start);
  let totalEffort = 0;
  for (let i = start; i < end; i++) { const id = seed.householdMembers[i]; roster[i - start] = id; totalEffort += seed.weeklyEffort[id]; }
  roster.sort((a, b) => seed.weeklyEffort[a] - seed.weeklyEffort[b] || a - b);
  return { nextTurn: roster[0] ?? -1, totalEffort, roster };
}

export function runBench(seed: PerfSeed, opts: { warmup?: number; iterations?: number } = {}): BenchResult {
  const { warmup = 200, iterations = 2000 } = opts;
  const t0 = process.hrtime.bigint();
  const { order, rankOf } = buildLeaderboardIndex(seed.xp);
  const indexBuildMs = Number(process.hrtime.bigint() - t0) / 1e6;
  const rng = createRng(seed.seed ^ 0x9e3779b9);
  const picks = Array.from({ length: iterations }, () => Math.floor(rng() * seed.players));
  const normalCount = seed.householdCount - seed.heavyCount;
  const slice = (lo: number, hi: number) => Array.from({ length: hi - lo }, (_, k) => ({ id: order[lo + k], xp: seed.xp[order[lo + k]], rank: lo + k + 1 }));
  const queries: Record<string, LatencyStats> = {
    leaderboard_top50: measure(() => slice(0, Math.min(50, order.length)), warmup, iterations),
    leaderboard_around_me: measure((i) => { const r = rankOf[picks[i % picks.length]]; return slice(Math.max(0, r - 5), Math.min(order.length, r + 6)); }, warmup, iterations),
    ...(normalCount > 0 ? { rota_normal_household: measure((i) => queryRota(seed, seed.heavyCount + (i % normalCount)), warmup, iterations) } : {}),
    ...(seed.heavyCount > 0 ? { rota_heavy_household: measure((i) => queryRota(seed, i % seed.heavyCount), warmup, iterations) } : {}),
  };
  return { players: seed.players, households: seed.householdCount, heavyHouseholds: seed.heavyCount, soloPlayers: seed.soloCount, indexBuildMs, queries };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t0 = process.hrtime.bigint();
  const seed = generateSeed();
  const seedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log(JSON.stringify({ node: process.version, platform: `${os.platform()}/${os.arch()}`, cpus: os.cpus().length, memGb: Number((os.totalmem() / 1024 ** 3).toFixed(1)), seedMs, ...runBench(seed) }, null, 2));
}
