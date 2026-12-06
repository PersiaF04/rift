import type { Span } from '@opentelemetry/api';

export type Log = (level: 'debug' | 'info' | 'warn' | 'error', msg: string, fields?: Record<string, unknown>) => void;

// Idempotency keys, credentials and contact details never reach logs.
export const PRIVATE_FIELD = /idempotency|authorization|cookie|token|secret|password|email|phone/i;

/** JSON lines stamped with the span's trace and span ids. */
export function spanLogger(write: (line: string) => void, span: Span, clock: () => Date = () => new Date()): Log {
  const { traceId, spanId } = span.spanContext();
  return (level, msg, fields = {}) => {
    const safe = Object.fromEntries(Object.entries(fields).filter(([k]) => !PRIVATE_FIELD.test(k)));
    write(JSON.stringify({ ...safe, at: clock().toISOString(), level, msg, trace_id: traceId, span_id: spanId }));
  };
}
