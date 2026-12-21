# AI cost ceiling, accounting and outage behaviour

Normative spec for AI spend limits, rate limits and vendor-outage fallbacks (E17, issue #110, Codex review point 3.6). Feeds implementation in #9; cross-lane E2E owner is Claude (`docs/prd/protocols.md`).

## Currency and windows

- **Unit:** integer **USD microdollars** (`1 USD = 1_000_000 uUSD`), stored as non-negative `BIGINT` in Postgres and integers in Redis (never floats). Display and eval reports (`costUsd`) divide by `1_000_000`.
- **Per-player budget window:** calendar month in UTC (`YYYY-MM`, resets `00:00:00Z` on the 1st).
- **System budget windows:** rolling 24 h UTC daily cap, calendar-month UTC cap, and a 5-minute burn-rate spike window (feeds E17.R5 cost-spike runbook).
- **Rate-limit windows:** Redis token buckets keyed by both `player_id` and `device_id` on every AI route; exhaustion returns `429 Too Many Requests` with integer `Retry-After` seconds (SRE 21).

## What counts

- **Counts (player and system caps):** every billable external AI call across `vision-ai` (cloud proof judging, Rank Trials, appeal council, Keeper model-fill), `realtime-ai` (live Keeper voice/vision session minutes/tokens) and `voice-ai` (Ledger narration, TTS, Echo portraits), including vendor-billed retries. Zero-retention tiers only (`docs/decisions.md`).
- **Does not count:** on-device scene check and redaction, `RIFT_PROVIDERS=replay` or fake calls, cached Keeper/Ledger responses, housemate confirmations, and local failures released before reaching a vendor.
- **Ledger fields:** every entry in `ai_cost_ledger` records `idempotency_key` (`UNIQUE`), `player_id`, `journey`, `vendor`, `model`, `pricing_version`, `reserved_uusd`, `actual_uusd`, `status` (`reserved | settled | released`) and timestamps.

## Caps and shedding priority

Defaults below are host-configured (never hardcoded in clients) and cover the free tier in #9 (paid tiers are out of scope for #9):

| Scope | Soft threshold | Hard cap | Enforcement |
| --- | --- | --- | --- |
| Per player (monthly UTC) | 80% (`1_200_000 uUSD`) | `$1.50` (`1_500_000 uUSD`) | At 80% shed `P3`; at 100% route to journey cap fallback (never reject proofs) |
| System (daily UTC) | 80% of daily budget | 100% of daily budget | At 80% shed `P3`; at 100% degrade `P2`, fallback `P1`, alert on-call |
| System (monthly UTC) | 80% of monthly budget | 100% of monthly budget | Same degradation ladder as daily cap + cost-spike runbook |

Shedding order under load or budget pressure (#9: media jobs are marked `sheddable` first):
1. **`P3` (`sheddable`):** `media-workers` -> `voice-ai` (weekly Ledger webtoon, narration, Echo portraits).
2. **`P2` (`degradable`):** `realtime-ai` (live Keeper) and Keeper model-fill (`vision-ai`).
3. **`P1` (`core`):** `proof-workers` -> `vision-ai` (cloud proof judging, Rank Trials, appeal council).

Per-route Redis token buckets (player and device): proof judging `10 burst / 2 min⁻¹`, Rift open `10 / 2 min⁻¹`, live Keeper token mint `3 / 1 per 10 min`, appeal council `3 / 1 h⁻¹`, Ledger trigger `2 / 1 d⁻¹`.

## Atomic reservation and reconciliation

AI calls never run inside a database transaction (`AGENTS.md`, DDIA). Every billable call uses a three-step reservation lifecycle:

1. **Reserve (short DB transaction):** lock the player and system budget rows for the active window with `SELECT ... FOR UPDATE` (isolation: `READ COMMITTED` with row lock + `UNIQUE(idempotency_key)` on `ai_cost_ledger`). If `spent_uusd + reserved_uusd + estimated_max_uusd > cap_uusd`, abort with `BUDGET_EXCEEDED` and make no vendor call. Duplicate `idempotency_key` returns the existing reservation.
2. **Call (outside any transaction):** invoke the vendor through the model router with the journey timeout and circuit breaker. For `realtime-ai`, reserve `max_session_uusd` before minting the short-lived token.
3. **Settle or release (new short transaction):** on response, compute `actual_uusd` from vendor usage and `pricing_version`, set `status = 'settled'`, and release `(reserved_uusd - actual_uusd)` back to available budget (log and alert if `actual_uusd > reserved_uusd`). On pre-vendor failure or timeout with no billable usage, set `status = 'released'` and refund 100%.
4. **Reaper:** a periodic sweep releases stale `reserved` rows older than `journey_timeout + 60 s` (or `realtime_token_ttl + 60 s`) so worker crashes never leak player budget.

## Circuit breaker and retry policy

Every AI vendor + model tier sits behind a shared circuit breaker in the model router (SRE 22):

- **Trip (`closed -> open`):** failure rate `>= 50%` over a 60 s sliding window (minimum 10 calls) or 5 consecutive timeouts / 5xx / vendor 429s.
- **Open:** fail fast in 0 ms without reserving budget or calling the vendor; cool-down 30 s.
- **Recovery (`half-open`):** allow 1 probe call; 2 consecutive successes close the breaker; any failure re-opens with exponential cool-down capped at 120 s.
- **Retries:** retry only on timeout, network reset, vendor `429` or `5xx` (never `4xx` validation/schema errors), using exponential backoff with full jitter (`base * 2^attempt * rand(0, 1)`). Retries share the reservation's `idempotency_key` and stop at the journey deadline.

## Per-journey timeouts, retries and fallbacks

| Journey | Priority | Timeout | Retries (jitter base) | Behaviour at cap | Behaviour on vendor outage / open breaker |
| --- | --- | --- | --- | --- | --- |
| Open Rift (Lens / Keeper, S3–S4) | `P2` | 3 s | 1 (200 ms) | Catalogue Rift + templated Keeper | Catalogue Rift + templated Keeper (no dead end) |
| Proof judging on doubt (S7–S8) | `P1` | 15 s | 2 (1 s, async) | Housemate confirmation (never reject) | Hold as `pending verification` (never reject); retry on recovery |
| Appeal council (S17) | `P1` | 20 s | 2 (2 s, async) | Housemate appeal queue | Hold as `pending verification` or route to housemate queue (24 h SLA) |
| Rank Trial judging (S12) | `P1` | 15 s | 2 (1 s, async) | Hold as `pending verification` / witness | Hold as `pending verification` (never fail trial for outage) |
| Live Keeper / Recall voice (E5/E7) | `P2` | 3 s mint / 120 s session | 1 on mint, 0 on stream | Templated text Recall (no token minted) | Templated text Recall; designed error copy if mid-session |
| Weekly Ledger & media (S18) | `P3` (`sheddable`) | 30 s / job | 2 (5 s, dead-letter) | Shed first; defer to next window (`Generation pending`) | Shed first; retry off-peak (`Generation pending`) |

## Handoff to #9

`#9` implements from this spec: (1) Redis per-player and per-device token buckets returning `429` + `Retry-After`, (2) Postgres `ai_cost_ledger` with atomic `SELECT ... FOR UPDATE` reservation, settlement and reaper in `uUSD`, (3) per-player monthly cap fallback to witness confirmation / `pending verification`, and (4) `sheddable` job marking for `media-workers`.
