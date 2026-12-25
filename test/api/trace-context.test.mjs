import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTraceparent, parseTraceparent } from '../../services/api/src/telemetry/trace-context.ts';

const TRACE = '4bf92f3577b34da6a3ce929d0e0e4736', SPAN = '00f067aa0ba902b7';

test('a W3C traceparent round-trips and is marked remote', () => {
  const ctx = parseTraceparent(` 00-${TRACE}-${SPAN}-01 `);
  assert.deepEqual(ctx, { traceId: TRACE, spanId: SPAN, traceFlags: 1, isRemote: true });
  assert.equal(formatTraceparent(ctx), `00-${TRACE}-${SPAN}-01`);
});

test('missing, malformed or all-zero traceparents give undefined', () => {
  for (const h of [undefined, '', 'garbage', `01-${TRACE}-${SPAN}-01`, `00-${TRACE}-${SPAN}`, `00-${'0'.repeat(32)}-${SPAN}-01`, `00-${TRACE}-${'0'.repeat(16)}-01`]) {
    assert.equal(parseTraceparent(h), undefined, String(h));
  }
});
