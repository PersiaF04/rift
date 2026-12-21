# Observability

OpenTelemetry traces, logs and metrics (E17.R2, issue #92). This page records what exists today.

## What exists

- **Traces** (`services/api/src/telemetry/http.ts`): one SERVER span per API request, named method plus route template (`GET /healthz`), or just the method when no route matches. Attributes: `http.request.method`, `http.route`, `http.response.status_code`; 5xx marks the span as an error.
- **Metrics** (same file): `rift.http.server.requests` counter and `http.server.request.duration` histogram (seconds), by method, route and status.
- **Logs** (`services/api/src/telemetry/log.ts`): JSON lines on stdout with `trace_id` and `span_id`; fields matching `PRIVATE_FIELD` (idempotency keys, tokens, contact details) are dropped.
- **SLOs and burn-rate alerts** (`observability/slo.ts`): p99 latency and error-budget SLOs for `open_rift`, `submit_proof` and `rank_up`, evaluated with SRE multi-window burn-rate rules (`fast_page`, `slow_page`, `slow_ticket`) and an injected alert sink.
- **Wiring**: `createServer` in `services/api/src/server.ts` takes an optional `telemetry`. The only endpoints are `/healthz` and `/readyz`, so those are what is traced.
- **Privacy**: spans never carry the URL, query or headers. `test/api/telemetry.test.mjs` sends an `Idempotency-Key` header and query parameter and asserts neither reaches spans or logs.

## Configuration (env names only, no secrets in code)

- `OTEL_SERVICE_NAME` (default `rift-api`), `OTEL_METRIC_EXPORT_INTERVAL` (ms, default 60000).
- `OTEL_TRACES_EXPORTER`, `OTEL_METRICS_EXPORTER`: `otlp`, `console` or `none`; default `otlp` when `OTEL_EXPORTER_OTLP_ENDPOINT` is set, else `none`.
- `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` (vendor credentials, from the host's secret store), read by the OTLP HTTP exporters.

## Not done yet

- **A proof traceable end to end** (the issue's acceptance item): no proof endpoint, outbox, queue or workers exist. Needs `traceparent` carried in outbox messages and worker spans (#5, #7, #10).
- **Vendor exporter / collector**: none chosen; nothing is exported from any deployed environment.
- **Workers, realtime and mobile spans**: those services don't exist yet; the app neither starts traces nor sends `traceparent`.
- **OTLP logs**: stdout JSON only, no OTel logs exporter.
- **Live SLO wiring**: `observability/slo.ts` evaluates journey samples against p99 and burn-rate rules, but journey metrics are not yet emitted by the API endpoints (only `/healthz` and `/readyz` exist).
