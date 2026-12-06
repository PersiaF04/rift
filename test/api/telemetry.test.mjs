import test from 'node:test';
import assert from 'node:assert/strict';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace';
import { MetricReader } from '@opentelemetry/sdk-metrics';
import { createServer } from '../../services/api/src/server.ts';
import { exporterKind, initTelemetry } from '../../services/api/src/telemetry/telemetry.ts';
import { spanLogger } from '../../services/api/src/telemetry/log.ts';

class FakeReader extends MetricReader { async onForceFlush() {} async onShutdown() {} }
const ok = { query: async () => ({ rows: [] }), tx: async (f) => f(ok) };
const bad = { query: async () => { throw new Error('down'); }, tx: async () => {} };

async function run(requests) {
  const exporter = new InMemorySpanExporter();
  const reader = new FakeReader();
  const lines = [];
  const telemetry = initTelemetry({ env: {}, spanExporter: exporter, metricReader: reader, write: (l) => lines.push(l) });
  for (const [db, path, headers] of requests) {
    const server = createServer({ db, clock: () => new Date(0), telemetry });
    await new Promise((r) => server.listen(0, r));
    await (await fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers })).text();
    await new Promise((r) => server.close(r));
  }
  await telemetry.flush();
  const metrics = (await reader.collect()).resourceMetrics.scopeMetrics.flatMap((s) => s.metrics);
  return { spans: exporter.getFinishedSpans(), lines, points: (n) => metrics.find((m) => m.descriptor.name === n).dataPoints };
}

test('one SERVER span per request, named by method and route template', async () => {
  const { spans } = await run([[ok, '/healthz'], [ok, '/readyz?x=1'], [ok, '/quests/42']]);
  const got = spans.map((s) => [s.name, s.attributes['http.response.status_code']]);
  assert.deepEqual(got, [['GET /healthz', 200], ['GET /readyz', 200], ['GET', 404]]);
});

test('idempotency keys never reach span attributes or logs; logs carry the trace id', async () => {
  const { spans, lines } = await run([[bad, '/readyz?idempotencyKey=KEY-123', { 'Idempotency-Key': 'KEY-123' }]]);
  const dump = JSON.stringify(spans.map((s) => [s.name, s.attributes, s.events])) + lines.join('\n');
  assert.ok(!/KEY-123|idempotency/i.test(dump));
  assert.equal(JSON.parse(lines[0]).trace_id, spans[0].spanContext().traceId);
  const out = [];
  spanLogger((l) => out.push(l), spans[0])('info', 'claimed', { idempotencyKey: 'K', taskType: 'dishes' });
  assert.equal('idempotencyKey' in JSON.parse(out[0]), false);
  assert.equal(JSON.parse(out[0]).taskType, 'dishes');
});

test('request count and duration histogram are recorded per route and status', async () => {
  const { points } = await run([[ok, '/healthz'], [ok, '/healthz'], [bad, '/readyz']]);
  const count = (p) => [p.attributes['http.route'], p.attributes['http.response.status_code'], p.value];
  assert.deepEqual(points('rift.http.server.requests').map(count), [['/healthz', 200, 2], ['/readyz', 503, 1]]);
  assert.deepEqual(points('http.server.request.duration').map((p) => p.value.count), [2, 1]);
});

test('exporters come from OTEL_* env names and default to none', () => {
  assert.equal(exporterKind({}, 'TRACES'), 'none');
  assert.equal(exporterKind({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4318' }, 'METRICS'), 'otlp');
  assert.equal(exporterKind({ OTEL_TRACES_EXPORTER: 'console' }, 'TRACES'), 'console');
  assert.equal(exporterKind({ OTEL_TRACES_EXPORTER: 'zipkin' }, 'TRACES'), 'none');
});
