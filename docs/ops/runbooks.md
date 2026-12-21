# Operations runbooks (E17.R5)

Runbooks for the three failure modes named in E17.R5 (#97). Every action follows `AGENTS.md`: no secrets in git or logs, no AI calls inside database transactions, and degraded journeys fall back instead of punishing players.

## 1. Vendor outage

Applies to `vision-ai` (judging models, Claude), `realtime-ai` (live Keeper), `voice-ai` (Ledger narration and portraits), `payments`, and `identity` (`docs/architecture/architecture.yaml`).

- **Trigger:** Elevated 5xx/timeout rates on `rift.http.server.requests` or worker logs (`trace_id`), circuit breaker open for an AI vendor (SRE 22), or `/readyz` returning `503`.
- **Immediate mitigation:**
  1. Confirm the vendor's circuit breaker is open; do not disable timeouts or retry synchronously inside a Postgres transaction.
  2. Keep proofs in `pending verification` — never reject a proof because a vendor failed (`AGENTS.md`). Leave housemate confirmation and one-tap appeal open.
  3. Shed `media-workers` first (`voice-ai` narration and portraits) so core proof and rota traffic keep priority.
  4. For `realtime-ai` outages, stop issuing live Keeper tokens and fall back to text Keeper prompts; for `payments`, let Stripe/store webhooks queue and replay idempotently on recovery.
- **Diagnosis:** Check stdout JSON logs by `trace_id` (`services/api/src/telemetry/log.ts`), vendor status pages, and `OTEL_EXPORTER_OTLP_ENDPOINT` metrics. Never log `Idempotency-Key`, tokens, or contact details.
- **Recovery and verification:** Wait for half-open circuit probes to succeed, drain `pending verification` proof jobs in FIFO order, verify error rate and p99 return within SLO, then re-enable `media-workers`.

## 2. Queue backlog

Applies to Postgres-backed proof/media queues and the outbox relay (`services/realtime/src/relay/relay.ts`).

- **Trigger:** Growing lag between committed outbox `pos` and consumer `cursor`, rising `pending verification` wait times, or `deadLetter` count increasing.
- **Immediate mitigation:**
  1. Pause `media-workers` first (Ledger webtoons and highlight reels are the first work to shed under load).
  2. Verify only one relay worker holds `withLock(consumer)` per consumer; stale locks stall `tick()` at 0 events.
  3. Check Postgres connection saturation and `/readyz` (`SELECT 1`); scale worker concurrency only after confirming DB headroom (DDIA 1).
- **Diagnosis:** Compare max outbox `pos` against `store.cursor(consumer)`, inspect dead-lettered events and error strings (failed sinks retry up to `maxAttempts` before `deadLetter`), and check whether downstream Redis or WebSocket sinks are timing out.
- **Recovery and verification:** Fix the failing sink, replay dead-lettered events idempotently (sinks must dedupe on `event.pos`), confirm lag trends to zero, then resume `media-workers`.

## 3. Cost spike

Applies to AI spend across `proof-workers`, `media-workers`, and `realtime-ai` (cost ceiling per weekly active player, #9 / #110).

- **Trigger:** Hourly AI spend exceeds budget burn rate, per-user AI cost approaches the ceiling in #9, or `rift.http.server.requests` shows abnormal bursts on AI-backed routes.
- **Immediate mitigation:**
  1. Enforce per-user rate limits on AI routes so excess requests return `429` with `Retry-After` (SRE 21).
  2. Pause `media-workers` (`voice-ai` narration and Echo portraits) immediately.
  3. Restrict `proof-workers` model router to on-device checks and the cheapest confident model tier; route low-confidence tasks to `pending verification` or housemate confirmation rather than escalating to expensive models.
- **Diagnosis:** Group spend by route, task type, and model tier; check for retry loops (broken idempotency keys or non-terminal worker errors), unredacted/oversized payloads, or a single household/player driving disproportionate calls.
- **Recovery and verification:** Patch the root cause, verify hourly spend and cost per active player are back under ceiling, then lift throttles in reverse order (proof router, rate limits, `media-workers`).

## Current gaps

Only `/healthz`, `/readyz`, `services/api/db/proof.sql`, OTel HTTP telemetry, and the outbox relay core exist on `main`. Alert thresholds, feature-flag kill switches (#95), SLO burn-rate alerts (#93), and the AI cost ledger (#9, #110) must be linked here as they land.
