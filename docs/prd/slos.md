# Journey SLOs and error-budget policy (E17.R2)

Service Level Objectives for RIFT's core user journeys (issue #111, Codex review point 3.7; feeds burn-rate alerts in #93 and runbooks in E17.R5). Every SLO follows the form **"X% of eligible requests succeed within Y s over Z days"** using a rolling **28-day** window (`Z = 28 days`, covering four full weekly rota/Ledger cycles) measured from OpenTelemetry traces and metrics (`docs/observability.md`).

## Eligible-request denominator rules

An **eligible request** is an authenticated, well-formed user request (or committed outbox event for async journeys) that enters the journey boundary. The denominator **excludes**:

- Client validation and auth errors (`400`, `401`, `403`, `404`, `409`, `422`), invalid/expired proof nonces, and failed device attestation.
- Per-user AI rate-limit responses (`429` with `Retry-After`, SRE 21); these are intentional load shedding tracked on a separate abuse/cost panel, never counted as server failures.
- Health/readiness probes (`/healthz`, `/readyz`), synthetic load tests, client-aborted connections, and offline-only tutorial replay (local to device).

Idempotent replays carrying a previously committed client `Idempotency-Key` that return the original receipt within target count as **good**.

## Journey SLO targets (rolling 28-day window)

| Journey | SLO target (`X% of eligible requests succeed within Y s over Z days`) | Error budget (28 d) | Eligible denominator |
| --- | --- | --- | --- |
| **Open Rift** | `99.5% of eligible requests succeed within 1.5 s over 28 days` | `0.5%` | Authenticated Lens Rift-open and quest-board reads (excluding offline tutorial replay) |
| **Submit proof** | `99.9% of eligible requests succeed within 2.0 s over 28 days` | `0.1%` | Attested, redacted proof uploads with valid nonce and client `Idempotency-Key` |
| **Proof verdict** | `99.0% of eligible requests succeed within 15.0 s over 28 days` | `1.0%` | Enqueued proof jobs for camera-gated task types from outbox commit to terminal verdict (`approved`/`rejected`) |
| **Rank-up** | `99.9% of eligible requests succeed within 1.0 s over 28 days` | `0.1%` | Eligible XP-award and Rank Trial commits (`SERIALIZABLE` / `SELECT ... FOR UPDATE` with `Idempotency-Key`) |
| **Leaderboard & rota freshness** | `99.5% of eligible events succeed within 5.0 s over 28 days` | `0.5%` | Committed outbox events (`pos`) relayed to Redis leaderboards and realtime sinks until sink ack |

## Pending verification as its own outcome

Per `AGENTS.md` (SRE 22), every AI vendor sits behind a circuit breaker with a timeout, and a proof is **never** rejected because a vendor failed. Proof verdict classifies every eligible proof job into **three mutually exclusive outcomes**:

1. **`verdict_within_target`** (`approved` or `rejected` within `15.0 s`): counts as **good** for the Proof verdict SLO.
2. **`pending_verification`** (vendor timeout, circuit breaker open, or queue fallback): recorded as its **own outcome** — never counted as a false rejection, HTTP `5xx`, or silent instant success. Governed by two separate guardrails:
   - **Entry rate:** `≤ 2.0%` of eligible proof jobs enter `pending verification` over `28 days`.
   - **Resolution SLO:** `99.0% of eligible pending proofs resolve within 300 s over 28 days` (via async verdict drain, housemate confirmation, or one-tap appeal).
3. **`failed`** (unhandled `5xx`, dead-lettered job, or dropped proof): consumes the Proof verdict availability error budget directly.

## Multi-window burn-rate alerts (SRE 4)

Each journey wires three alerts on its 28-day error budget (`672 h`) plus a dedicated pending-verification spike alert (#93):

| Severity | Burn rate | Long / short window | 28 d budget consumed | Action |
| --- | --- | --- | --- | --- |
| **Page (fast burn)** | `14.4×` | `1 h` / `5 m` | `2.1%` | Page on-call immediately; execute matching runbook |
| **Page (slow burn)** | `6.0×` | `6 h` / `30 m` | `5.4%` | Page on-call; investigate regression or vendor degradation |
| **Ticket (drift)** | `1.0×` | `3 d` / `6 h` | `10.7%` | File prioritized reliability issue for next sprint |
| **Pending spike** | `> 5.0%` pending rate | `15 m` / `5 m` | Separate from 5xx budget | Page on-call; trigger Vendor Outage / Queue Backlog runbook |

## Error-budget policy

Error-budget balance is computed continuously over the rolling 28-day window per journey:

- **> 50% remaining:** Normal feature delivery and deploys.
- **25%–50% remaining:** Triage open latency/reliability issues for the burning journey before starting new feature work.
- **0% remaining (budget exhausted):**
  1. **Release freeze:** Freeze non-emergency feature releases on the affected journey/service. Only P0 security patches, rollbacks, bug fixes, and reliability work may ship.
  2. **Postmortem:** Complete a blameless postmortem within 48 hours with at least one tracked corrective action.
  3. **Load shedding order:** Shed `media-workers` (Ledger narration and Echo portraits) first, enforce per-user `429` with `Retry-After` on AI routes, and keep proofs in `pending verification` / housemate confirmation rather than rejecting.
  4. **Unfreeze:** Lift the freeze once the rolling 28-day budget returns above `0%` (or Persia records a dated exception and mitigation plan in `docs/decisions.md`).
