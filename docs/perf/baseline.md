# Performance baseline: 1M players with skewed households (#96, E17.R4)

## Method
- **Command:** `node scripts/perf/bench.ts` (`scripts/perf/seed.ts` + `scripts/perf/bench.ts`)
- **Host:** Linux x64, 2 vCPU, 7.7 GB RAM, Node `v24.22.3`, run on 2026-12-21
- **Seed (`seed=20261221`):** 1,000,000 players; 25 heavy households of 200 members (5,000); 186,282 normal households of 2–6 members (745,000); 250,000 solo players; heavy-tailed XP (`u^4 * 35000`) and weekly rota effort (`0..17`).
- **Timing:** `process.hrtime.bigint()`, 200 warmup calls, 2,000 measured iterations per query, nearest-rank percentiles (`ceil(p/100 * n) - 1`).

## Recorded numbers (1,000,000 players)

| Operation | n | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) |
| --- | --- | --- | --- | --- | --- |
| Seed generation (`generateSeed`) | 1 | 70.50 | — | — | — |
| Leaderboard index build (`buildLeaderboardIndex`) | 1 | 16.39 | — | — | — |
| `leaderboard_top50` (global top 50) | 2000 | 0.0050 | 0.0061 | 0.0119 | 0.7233 |
| `leaderboard_around_me` (rank + ±5 window) | 2000 | 0.0023 | 0.0045 | 0.0056 | 0.3155 |
| `rota_normal_household` (2–6 members, fair sort) | 2000 | 0.0006 | 0.0013 | 0.0017 | 0.0151 |
| `rota_heavy_household` (200 members, fair sort) | 2000 | 0.0269 | 0.0283 | 0.0348 | 0.2172 |

Heavy 200-member households are ~22× slower at p95 and ~21× slower at p99 than normal 2–6 member households.

## Scope and gaps
Measures the in-process indexed query shapes at 1M-player scale. Postgres tables (`#5`, `#6`) and the Redis outbox leaderboard projection (`#10`) are not on `main` yet, so network RTT, SQL planner/disk I/O and lock contention are excluded; re-run against Postgres + Redis once those land.

## Capacity plan (DDIA 1: scale in order)
1. **Bigger box first:** 1M players (~200 MB raw rows + indexes) fits in memory on one managed Postgres + Redis instance; keep leaderboards in Redis ZSETs fed from the outbox and index rota claims on `(household_id, week)`.
2. **Read replicas:** add a Postgres read replica only when measured rota/profile read p95 exceeds 50 ms or primary CPU sustains >65%.
3. **Sharding last:** shard by `household_id` only if single-primary write throughput (proof awards + outbox) saturates; cap or paginate households above 200 members to bound rota tail latency.
