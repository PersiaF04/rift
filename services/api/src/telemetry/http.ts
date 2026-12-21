import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { spanLogger } from './log.ts';
import type { Log } from './log.ts';
import type { Telemetry } from './telemetry.ts';
import { extractParentContext, formatTraceparent } from './trace-context.ts';

export type Handler = (req: IncomingMessage, res: ServerResponse, log: Log, traceparent?: string) => unknown;

/** One SERVER span, count and duration per request. Attributes: method, route template, status; never URL, query or headers. */
export function traced(t: Telemetry, routeOf: (req: IncomingMessage) => string | undefined, handler: Handler, clock?: () => Date): RequestListener {
  const requests = t.meter.createCounter('rift.http.server.requests', { description: 'HTTP requests handled' });
  const duration = t.meter.createHistogram('http.server.request.duration', { unit: 's' });
  return (req, res) => {
    const method = req.method ?? 'GET';
    const route = routeOf(req);
    const attrs = { 'http.request.method': method, ...(route ? { 'http.route': route } : {}) };
    const incoming = typeof req.headers.traceparent === 'string' ? req.headers.traceparent : undefined;
    const span = t.tracer.startSpan(route ? `${method} ${route}` : method, { kind: SpanKind.SERVER, attributes: attrs }, extractParentContext(incoming));
    const start = performance.now();
    res.once('close', () => {
      const done = { ...attrs, 'http.response.status_code': res.statusCode };
      span.setAttribute('http.response.status_code', res.statusCode);
      if (res.statusCode >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
      span.end();
      requests.add(1, done);
      duration.record((performance.now() - start) / 1000, done);
    });
    return handler(req, res, spanLogger(t.write, span, clock), formatTraceparent(span.spanContext()));
  };
}
