import type { Span } from '@opentelemetry/api';

export type Log = (level: 'debug' | 'info' | 'warn' | 'error', msg: string, fields?: Record<string, unknown>) => void;

// Idempotency keys, credentials, contact details, proof nonces, invite codes and image data never reach logs.
export const PRIVATE_FIELD = /idempotency|authorization|cookie|token|secret|password|email|phone|nonce|invite|frame|image/i;

/** Drops private keys at every depth of objects and arrays; cycles become '[Circular]'. */
export function scrubPrivate(value: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  const out = Array.isArray(value)
    ? value.map((v) => scrubPrivate(v, seen))
    : Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .filter(([k]) => !PRIVATE_FIELD.test(k))
      .map(([k, v]) => [k, scrubPrivate(v, seen)]));
  seen.delete(value);
  return out;
}

/** JSON lines stamped with the span's trace and span ids. */
export function spanLogger(write: (line: string) => void, span: Span, clock: () => Date = () => new Date()): Log {
  const { traceId, spanId } = span.spanContext();
  return (level, msg, fields = {}) => {
    const safe = scrubPrivate(fields) as Record<string, unknown>;
    write(JSON.stringify({ ...safe, at: clock().toISOString(), level, msg, trace_id: traceId, span_id: spanId }));
  };
}
