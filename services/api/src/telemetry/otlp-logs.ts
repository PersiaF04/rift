import { PRIVATE_FIELD } from './log.ts';

type Env = Record<string, string | undefined>;
type OtlpValue = { stringValue: string } | { boolValue: boolean } | { intValue: string } | { doubleValue: number };

const SEVERITY: Record<string, [number, string]> = { debug: [5, 'DEBUG'], info: [9, 'INFO'], warn: [13, 'WARN'], error: [17, 'ERROR'] };
const RESERVED = new Set(['at', 'level', 'msg', 'trace_id', 'span_id']);

export function otlpLogsUrl(env: Env): string {
  const dedicated = env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT?.trim();
  if (dedicated) return dedicated;
  const base = env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  return base ? `${base.replace(/\/+$/, '')}/v1/logs` : 'http://localhost:4318/v1/logs';
}

export function parseOtlpHeaders(raw?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const part of (raw ?? '').split(',')) {
    const eq = part.indexOf('=');
    const key = eq > 0 ? part.slice(0, eq).trim() : '';
    const val = eq > 0 ? part.slice(eq + 1).trim() : '';
    if (key && val) headers[key] = decodeURIComponent(val);
  }
  return headers;
}

const toAnyValue = (v: unknown): OtlpValue =>
  typeof v === 'string' ? { stringValue: v }
    : typeof v === 'boolean' ? { boolValue: v }
      : typeof v === 'number' ? (Number.isInteger(v) ? { intValue: String(v) } : { doubleValue: v })
        : { stringValue: JSON.stringify(v) };

export function toOtlpLogRecord(line: string): Record<string, unknown> | undefined {
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(line) as Record<string, unknown>; } catch { return undefined; }
  const ms = typeof parsed.at === 'string' ? Date.parse(parsed.at) : NaN;
  const [severityNumber, severityText] = SEVERITY[String(parsed.level ?? 'info')] ?? SEVERITY.info;
  const attributes = Object.entries(parsed)
    .filter(([k, v]) => !RESERVED.has(k) && v !== undefined && !PRIVATE_FIELD.test(k))
    .map(([key, value]) => ({ key, value: toAnyValue(value) }));
  return {
    timeUnixNano: `${BigInt(Number.isFinite(ms) ? ms : Date.now()) * 1_000_000n}`,
    severityNumber,
    severityText,
    body: { stringValue: String(parsed.msg ?? '') },
    ...(typeof parsed.trace_id === 'string' ? { traceId: parsed.trace_id } : {}),
    ...(typeof parsed.span_id === 'string' ? { spanId: parsed.span_id } : {}),
    ...(attributes.length > 0 ? { attributes } : {}),
  };
}

export interface OtlpLogExporterDeps {
  env: Env; serviceName: string; fetch?: typeof globalThis.fetch;
  maxBatchSize?: number; maxQueueSize?: number; onError?: (err: unknown) => void;
}

export function createOtlpLogExporter(deps: OtlpLogExporterDeps) {
  const url = otlpLogsUrl(deps.env);
  const headers = { 'content-type': 'application/json', ...parseOtlpHeaders(deps.env.OTEL_EXPORTER_OTLP_LOGS_HEADERS ?? deps.env.OTEL_EXPORTER_OTLP_HEADERS) };
  const send = deps.fetch ?? globalThis.fetch;
  const maxBatchSize = deps.maxBatchSize ?? 64;
  const maxQueueSize = deps.maxQueueSize ?? 512;
  const queue: Record<string, unknown>[] = [];
  let closed = false;

  async function flush(): Promise<void> {
    if (queue.length === 0) return;
    const logRecords = queue.splice(0, queue.length);
    const body = JSON.stringify({
      resourceLogs: [{ resource: { attributes: [{ key: 'service.name', value: { stringValue: deps.serviceName } }] }, scopeLogs: [{ scope: { name: '@rift/api' }, logRecords }] }],
    });
    try {
      const res = await send(url, { method: 'POST', headers, body });
      if (!res.ok) deps.onError?.(new Error(`OTLP logs export failed: ${res.status}`));
    } catch (err) { deps.onError?.(err); }
  }

  return {
    enqueue(line: string) {
      if (closed) return;
      const rec = toOtlpLogRecord(line);
      if (!rec) return;
      if (queue.length >= maxQueueSize) queue.shift();
      queue.push(rec);
      if (queue.length >= maxBatchSize) void flush();
    },
    flush,
    async shutdown() { closed = true; await flush(); },
  };
}
