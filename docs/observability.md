# Observability

OpenTelemetry traces, logs and metrics (E17.R2, issue #92). This page records what exists today.

## What exists

- **Traces** (`services/api/src/telemetry/http.ts`, `trace-context.ts`): one SERVER span per API request, named method plus route template (`GET /healthz`), or just the method when no route matches. Incoming W3C `traceparent` headers continue the caller's trace; invalid or all-zero headers start a fresh root trace. `traceConsumer` parents outbox relay and worker CONSUMER spans to `OutboxEvent.traceparent`. Attributes: `http.request.method`, `http.route`, `http.response.status_code`; 5xx marks the span as an error.
- **Mobile trace context** (`apps/mobile/src/api/trace.ts`): zero-dependency W3C `traceparent` generator with injected randomness for outbound API calls.
- **Metrics** (same file): `rift.http.server.requests` counter and `http.server.request.duration` histogram (seconds), by method, route and status.
- **Logs** (`services/api/src/telemetry/log.ts`): JSON lines on stdout with `trace_id` and `span_id`; fields matching `PRIVATE_FIELD` (idempotency keys, tokens, contact details) are dropped.
- **Wiring**: `createServer` in `services/api/src/server.ts` takes an optional `telemetry`. `OutboxEvent` in `services/realtime/src/relay/relay.ts` carries an optional `traceparent`. `test/observability/e2e-proof-trace.test.mjs` verifies a proof trace end to end across mobile, API, outbox relay and worker spans.
- **Privacy**: spans never carry the URL, query or headers. `test/api/telemetry.test.mjs` sends an `Idempotency-Key` header and query parameter and asserts neither reaches spans or logs.
- **Journey SLOs and burn-rate alerts** (`observability/slo.ts`, `test/observability/slo.test.mjs`): 28-day p99 SLOs matching `docs/prd/slos.md`, eligible-request denominator filtering, multi-window burn-rate alerts (`14.4x`, `6.0x`, `1.0x`), pending-verification spike alert (`> 5%`), and injected alert dispatch.

## Configuration (env names only, no secrets in code)

- `OTEL_SERVICE_NAME` (default `rift-api`), `OTEL_METRIC_EXPORT_INTERVAL` (ms, default 60000).
- `OTEL_TRACES_EXPORTER`, `OTEL_METRICS_EXPORTER`: `otlp`, `console` or `none`; default `otlp` when `OTEL_EXPORTER_OTLP_ENDPOINT` is set, else `none`.
- `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` (vendor credentials, from the host's secret store), read by the OTLP HTTP exporters.

## Not done yet

- **Live proof endpoint wiring**: once the proof submission HTTP route and proof worker land, wire them to pass `traceparent` into the Postgres outbox row and wrap the consumer with `traceConsumer`.
- **Vendor exporter / collector**: none chosen; nothing is exported from any deployed environment.
- **OTLP logs**: stdout JSON only, no OTel logs exporter.
