# Performance measurements

Measured baselines against production-sized skewed seeds (`BRIEF.md`, E10.R2).

## Leaderboards (`scripts/perf/leaderboard-bench.ts`)

- **Seed:** 1,000,000 players (`seed=42`), 5 heavy households of 100 members each, ~99,900 regular 5-person households, ~499,750 solo players, power-law XP distribution (`10 + 1000 * u^4`).
- **Store:** `createMemoryLeaderboardStore()` (in-process baseline; Redis adapter will add network RTT and RESP encoding).
- **Environment:** Node `v24.22.3`, Linux x86_64, 2 vCPU, 500 queries per workload.

| Workload | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | ---: | ---: | ---: |
| Household leaderboard (heavy, 100 members, top 50) | 0.0148 | 0.0208 | 0.0564 |
| Household leaderboard (regular, 5 members, top 50) | 0.0032 | 0.0046 | 0.0065 |
| Friends leaderboard (50 friends across 1M players) | 0.0386 | 0.0523 | 0.2009 |

- **Full rebuild from 1,000,000 awards:** `2364.64 ms` (~423k awards/s).

### Reproduce

```sh
node scripts/perf/leaderboard-bench.ts
```
