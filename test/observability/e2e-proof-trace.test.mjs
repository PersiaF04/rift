import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace';
import { MetricReader } from '@opentelemetry/sdk-metrics';
import { createTraceparentFactory, traceHeaders } from '../../apps/mobile/src/api/trace.ts';
import { traced } from '../../services/api/src/telemetry/http.ts';
import { initTelemetry } from '../../services/api/src/telemetry/telemetry.ts';
import { parseTraceparent, traceConsumer } from '../../services/api/src/telemetry/trace-context.ts';
import { createRelay } from '../../services/realtime/src/relay/relay.ts';

class FakeReader extends MetricReader { async onForceFlush() {} async onShutdown() {} }

function memoryOutbox() {
  const events = [];
  let pos = 0;
  let cur = 0;
  return {
    enqueue(type, payload, traceparent) { events.push({ pos: ++pos, type, payload, traceparent }); },
    store: {
      withLock: async (_c, fn) => fn(),
      cursor: async () => cur,
      readAfter: async (after, limit) => events.filter((e) => e.pos > after).slice(0, limit),
      advance: async (_c, next) => { cur = next; },
      deadLetter: async (_c, e) => { cur = e.pos; },
    },
  };
}

test('a proof is traceable end to end across mobile, API, outbox relay and worker spans', async () => {
  const exporter = new InMemorySpanExporter();
  const lines = [];
  const telemetry = initTelemetry({ env: {}, spanExporter: exporter, metricReader: new FakeReader(), write: (l) => lines.push(l) });
  const outbox = memoryOutbox();
  const nextTraceparent = createTraceparentFactory((n) => randomBytes(n).toString('hex'));
  const mobileTraceparent = nextTraceparent();
  const mobileCtx = parseTraceparent(mobileTraceparent);

  const server = createHttpServer(traced(
    telemetry,
    (req) => (req.method === 'POST' && req.url === '/proofs' ? '/proofs' : undefined),
    (_req, res, log, traceparent) => {
      outbox.enqueue('proof.submitted', { proofId: 'p-1' }, traceparent);
      log('info', 'proof accepted', { proofId: 'p-1', idempotencyKey: 'SECRET-KEY' });
      res.writeHead(202).end();
    },
  ));
  await new Promise((r) => server.listen(0, r));
  await fetch(`http://127.0.0.1:${server.address().port}/proofs`, {
    method: 'POST',
    headers: { ...traceHeaders(mobileTraceparent), 'Idempotency-Key': 'SECRET-KEY' },
  });
  await new Promise((r) => server.close(r));

  const relay = createRelay({
    consumer: 'proof-pipeline',
    store: outbox.store,
    sinks: [
      { apply: (e) => traceConsumer(telemetry.tracer, 'worker.proof.verify', e.traceparent, { 'rift.event.type': e.type }, async () => {}) },
      { apply: (e) => traceConsumer(telemetry.tracer, 'realtime.publish', e.traceparent, { 'rift.event.pos': e.pos }, async () => {}) },
    ],
  });
  assert.equal(await relay.tick(), 1);
  await telemetry.flush();

  const spans = exporter.getFinishedSpans();
  assert.deepEqual(spans.map((s) => s.name), ['POST /proofs', 'worker.proof.verify', 'realtime.publish']);
  const [apiSpan, workerSpan, realtimeSpan] = spans;
  for (const s of spans) assert.equal(s.spanContext().traceId, mobileCtx.traceId);
  assert.equal(apiSpan.parentSpanContext?.spanId, mobileCtx.spanId);
  assert.equal(workerSpan.parentSpanContext?.spanId, apiSpan.spanContext().spanId);
  assert.equal(realtimeSpan.parentSpanContext?.spanId, apiSpan.spanContext().spanId);
  assert.equal(JSON.parse(lines[0]).trace_id, mobileCtx.traceId);
  assert.ok(!/SECRET-KEY/i.test(lines[0]));
});

test('malformed or all-zero traceparent headers are ignored and rejected by the mobile factory', () => {
  assert.equal(parseTraceparent(undefined), undefined);
  assert.equal(parseTraceparent('not-a-header'), undefined);
  assert.equal(parseTraceparent('00-00000000000000000000000000000000-0000000000000001-01'), undefined);
  assert.equal(parseTraceparent('00-00000000000000000000000000000001-0000000000000000-01'), undefined);
  assert.throws(() => createTraceparentFactory((n) => '00'.repeat(n))());
});
