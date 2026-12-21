# E10 Social Scoring Rules

Authoritative specification for leaderboards (E10.R2), async co-op Rifts (E10.R3), and weekly XP duels (E10.R4). Server decides every score, verdict and XP award using pure rules in `packages/rules`; clients only preview. Derived Redis boards are fed solely from the transactional outbox and are rebuildable from Postgres.

## 1. Eligibility

- **Boards (v1):** Household (active household members) and Friends (accepted mutual friends plus viewer). No global leaderboard in v1.
- **Account gate:** Eligible players are claimed, non-deleted, non-suspended, age-gated (13+) accounts that have not opted out. Anonymous accounts play solo until account claim.
- **Eligible XP:** Only server-finalised `xp_award` events (verified proof, housemate confirmation, upheld appeal, or co-op payout) within the period count. Pending verification, rejected/revoked proofs, and offline tutorial previews never count. Rest-day and return bonuses accrue to personal rank only so social boards reflect active clears without punishing rest.
- **Blocks and privacy:** Blocked users are mutually invisible on Friends boards and cannot challenge or join each other's duels or co-op Rifts. A per-friend privacy level that hides XP excludes that friend from the viewer's Friends board without unfriending. Leaving a household removes the member from its live board via the outbox; closed period snapshots stay immutable.

## 2. Periods and Timezone

- **Period window:** Weekly ISO week `[Monday 00:00:00, next Monday 00:00:00)`.
- **Attribution:** Every XP award is bucketed by its server-recorded `awarded_at` UTC instant, never client clock time.
- **Timezone anchors:**
  - **Household board:** Anchored to the household's IANA timezone (default `UTC`), converted to UTC instants at query/reset time. DST shifts (167 h / 169 h weeks) still reset at local Monday `00:00:00`. Timezone edits take effect at the next weekly reset, never mid-period.
  - **Friends board and Duels:** Anchored to `UTC` (`YYYY-Www`) so cross-timezone friends share an identical 168-hour window and deterministic Redis keys.
- **Late awards:** An appeal upheld after a period closes credits personal XP in the current period and never mutates a closed board or settled duel.

## 3. Ties

- **Leaderboard display rank:** Standard competition ranking (`1, 1, 3`); equal eligible XP shares the displayed rank.
- **Leaderboard tie-breakers (deterministic row order for Postgres/Redis rebuild parity):**
  1. Higher period `xp` (descending).
  2. Higher count of verified clears in the period (descending).
  3. Earlier `last_award_at` UTC timestamp (ascending).
  4. Lexicographic `player_id` (ascending).
- **Duel ties:** Equal eligible `xp` at period close settles as `draw` (no winner, no loser, no forced tie-breaker).

## 4. Opt-Outs

- **Board opt-outs:** Independent per-player toggles for Household and Friends boards (default opted in). Opting out emits an outbox event that removes the player from the live Redis board while keeping personal XP, stats and Ledger intact.
- **Re-opting in:** Allowed at any time; the outbox/rebuild restores the player's current-period eligible XP from Postgres with no loss or double count.
- **Duel opt-out:** Separate `allow_duels` toggle (default on). When off, new challenges fail with a clear reason; an already-active duel continues unless explicitly forfeited.
- **Account deletion:** Deletion tombstones the account and purges live board entries and active duels via the outbox (E14.R2).

## 5. Duel Lifecycle and Forfeits

| State | Entry / transition | Terminal |
| --- | --- | --- |
| `pending` | Created by a non-blocked friend or housemate with client `idempotency_key`; max one pending/active duel per pair per ISO week (unique constraint). | No |
| `active` | Accepted by opponent before expiry (24 h or `period_end`, whichever is earlier). Scores eligible XP awarded in `[max(accepted_at, period_start), period_end)` UTC. | No |
| `declined` / `cancelled` / `expired` | Declined by opponent, cancelled by challenger while `pending`, or unaccepted at expiry. | Yes |
| `settled` | Server settles at `now >= period_end` as `win`, `loss`, or `draw` (0–0 is `draw`). Immutable once committed. | Yes |
| `forfeited` | Explicit forfeit by a participant during `active`, or auto-forfeit if a participant blocks the opponent or deletes their account. Opponent wins; forfeiter loses no personal XP. | Yes |

- **Isolation:** Every state transition and settlement runs in a `SERIALIZABLE` transaction (or `SELECT ... FOR UPDATE` on the duel row) with a unique constraint on settlement and client `idempotency_key` so concurrent workers or retries resolve once (DDIA 8, 13).

## 6. Co-op Share to XP

- **Contribution shares:** Async co-op Rifts have 2+ participants with integer `share_pct` values (`1..100`) that must sum to exactly `100` for full payout.
- **Concurrency:** Share claims, edits and final payout run under `SELECT ... FOR UPDATE` on the co-op Rift row (or `SERIALIZABLE`), enforcing `SUM(share_pct) <= 100` and a unique constraint on `(coop_rift_id, player_id)` XP awards with client `idempotency_key`.
- **Share-to-XP formula:** Given server-computed `pool_xp = round(base_xp * proof_strength_factor)` from `packages/rules`:
  - Base share: `raw_i = floor(pool_xp * share_pct_i / 100)`.
  - Rounding remainder `r = pool_xp - sum(raw_i)` is distributed `+1` XP at a time by largest remainder `(pool_xp * share_pct_i) % 100` descending, tie-broken by earlier `joined_at` then lexicographic `player_id`, guaranteeing `sum(award_i) === pool_xp`.
- **Partial / expired Rifts:** If a co-op Rift expires with `< 100%` claimed, verified contributors receive `floor(pool_xp * share_pct_i / 100)` (never inflated above their claimed share); unverified shares earn `0` XP.
- **Downstream scoring:** Each contributor's co-op payout emits a normal `xp_award` outbox event and counts toward leaderboards and active duels in the period of `awarded_at`.
