import test from 'node:test';
import assert from 'node:assert/strict';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace';
import { MetricReader } from '@opentelemetry/sdk-metrics';
import { createServer } from '../../services/api/src/server.ts';
import { createOtlpLogExporter, otlpLogsUrl, parseOtlpHeaders, toOtlpLogRecord } from '../../services/api/src/telemetry/otlp-logs.ts';
import { exporterKind, initTelemetry } from '../../services/api/src/telemetry/telemetry.ts';

class FakeReader extends MetricReader { async onForceFlush() {} async onShutdown() {} }
const bad = { query: async () => { throw new Error('down'); }, tx: async () => {} };

test('LOGS exporter config resolves OTEL_* env names, endpoint and headers', () => {
  assert.equal(exporterKind({}, 'LOGS'), 'none');
  assert.equal(exporterKind({ OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'http://col:4318/v1/logs' }, 'LOGS'), 'otlp');
  assert.equal(exporterKind({ OTEL_LOGS_EXPORTER: 'console' }, 'LOGS'), 'console');
  assert.equal(otlpLogsUrl({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://col:4318/' }), 'http://col:4318/v1/logs');
  assert.equal(otlpLogsUrl({ OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'http://col:4318/custom' }), 'http://col:4318/custom');
  assert.deepEqual(parseOtlpHeaders('Authorization=Bearer%20tok, x-org = rift '), { Authorization: 'Bearer tok', 'x-org': 'rift' });
});

test('initTelemetry exports trace-stamped OTLP/HTTP JSON logs without leaking private fields', async () => {
  const sent = [];
  const exporter = new InMemorySpanExporter();
  const telemetry = initTelemetry({
    env: { OTEL_SERVICE_NAME: 'rift-api-test', OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'http://collector:4318/v1/logs', OTEL_EXPORTER_OTLP_HEADERS: 'Authorization=Bearer%20secret-tok' },
    spanExporter: exporter, metricReader: new FakeReader(), write: () => {},
    logFetch: async (url, init) => { sent.push({ url, init }); return new Response('', { status: 200 }); },
  });
  const server = createServer({ db: bad, clock: () => new Date(1_700_000_000_000), telemetry });
  await new Promise((r) => server.listen(0, r));
  await (await fetch(`http://127.0.0.1:${server.address().port}/readyz`, { headers: { 'Idempotency-Key': 'KEY-999' } })).text();
  await new Promise((r) => server.close(r));
  await telemetry.flush();
  const span = exporter.getFinishedSpans()[0];
  await telemetry.shutdown();

  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'http://collector:4318/v1/logs');
  assert.equal(sent[0].init.headers.Authorization, 'Bearer secret-tok');
  assert.ok(!/KEY-999|idempotency/i.test(sent[0].init.body));
  const payload = JSON.parse(sent[0].init.body);
  const rec = payload.resourceLogs[0].scopeLogs[0].logRecords[0];
  assert.equal(payload.resourceLogs[0].resource.attributes[0].value.stringValue, 'rift-api-test');
  assert.deepEqual([rec.traceId, rec.spanId, rec.severityNumber, rec.body.stringValue],
    [span.spanContext().traceId, span.spanContext().spanId, 13, 'readiness check failed']);
});

test('toOtlpLogRecord redacts private fields and preserves typed attributes', () => {
  const rec = toOtlpLogRecord(JSON.stringify({
    at: '2026-01-01T00:00:00.000Z', level: 'error', msg: 'boom', idempotencyKey: 'SECRET', taskType: 'dishes', attempts: 2, score: 0.95, ok: false,
  }));
  assert.equal(rec.severityText, 'ERROR');
  assert.deepEqual(rec.attributes, [
    { key: 'taskType', value: { stringValue: 'dishes' } }, { key: 'attempts', value: { intValue: '2' } },
    { key: 'score', value: { doubleValue: 0.95 } }, { key: 'ok', value: { boolValue: false } },
  ]);
});

test('errors are isolated, shutdown awaits in-flight uploads, and timer flushes sparse logs', async () => {
  const errors = [];
  let release, calls = 0, finished = false;
  const logs = createOtlpLogExporter({
    env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4318' }, serviceName: 'rift-api', maxBatchSize: 1, flushIntervalMs: 10,
    fetch: async () => { calls += 1; await new Promise((r) => { release = r; }); finished = true; return new Response('err', { status: 500 }); },
    onError: (e) => errors.push(e),
  });
  logs.enqueue(JSON.stringify({ at: '2026-01-01T00:00:00.000Z', level: 'info', msg: 'a' }));
  const shuttingDown = logs.shutdown();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(finished, false);
  release();
  await shuttingDown;
  logs.enqueue(JSON.stringify({ at: '2026-01-01T00:00:00.000Z', level: 'info', msg: 'b' }));
  assert.deepEqual([finished, calls, errors.length], [true, 1, 1]);

  let timerSent = 0;
  const sparse = createOtlpLogExporter({
    env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4318' }, serviceName: 'rift-api', flushIntervalMs: 10,
    fetch: async () => { timerSent += 1; return new Response('', { status: 200 }); },
  });
  sparse.enqueue(JSON.stringify({ at: '2026-01-01T00:00:00.000Z', level: 'warn', msg: 'alone' }));
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(timerSent, 1);
});
