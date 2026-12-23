import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ConsoleMetricExporter, MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import type { MetricReader } from '@opentelemetry/sdk-metrics';
import { BatchSpanProcessor, ConsoleSpanExporter, TracerProvider } from '@opentelemetry/sdk-trace';
import type { SpanExporter } from '@opentelemetry/sdk-trace';
import { createOtlpLogExporter } from './otlp-logs.ts';

export type Env = Record<string, string | undefined>;
export interface TelemetryDeps { env: Env; spanExporter?: SpanExporter; metricReader?: MetricReader; write?: (line: string) => void; logFetch?: typeof globalThis.fetch }

/** Standard OTEL_* names only; OTLP credentials stay in OTEL_EXPORTER_OTLP_HEADERS, read by the exporter. */
export function exporterKind(env: Env, signal: 'TRACES' | 'METRICS' | 'LOGS'): 'otlp' | 'console' | 'none' {
  const hasEndpoint = Boolean(env.OTEL_EXPORTER_OTLP_ENDPOINT || (signal === 'LOGS' && env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT));
  const kind = env[`OTEL_${signal}_EXPORTER`] ?? (hasEndpoint ? 'otlp' : 'none');
  return kind === 'otlp' || kind === 'console' ? kind : 'none';
}

type ExporterKind = ReturnType<typeof exporterKind>;

function defaultSpanExporter(kind: ExporterKind): SpanExporter | undefined {
  return { otlp: () => new OTLPTraceExporter(), console: () => new ConsoleSpanExporter(), none: () => undefined }[kind]();
}

/** A periodic reader for the chosen exporter, every OTEL_METRIC_EXPORT_INTERVAL ms (default 60s). */
function defaultMetricReader(env: Env, kind: ExporterKind): MetricReader | undefined {
  const exporter = { otlp: () => new OTLPMetricExporter(), console: () => new ConsoleMetricExporter(), none: () => undefined }[kind]();
  const exportIntervalMillis = Number(env.OTEL_METRIC_EXPORT_INTERVAL) || 60_000;
  return exporter && new PeriodicExportingMetricReader({ exporter, exportIntervalMillis });
}

export function initTelemetry({ env, spanExporter, metricReader, write, logFetch }: TelemetryDeps) {
  const serviceName = env.OTEL_SERVICE_NAME || 'rift-api';
  const resource = resourceFromAttributes({ 'service.name': serviceName });
  const traces = exporterKind(env, 'TRACES');
  const metrics = exporterKind(env, 'METRICS');
  const logs = exporterKind(env, 'LOGS');
  const exporter = spanExporter ?? defaultSpanExporter(traces);
  const reader = metricReader ?? defaultMetricReader(env, metrics);
  const tracers = new TracerProvider({ resource, spanProcessors: exporter ? [new BatchSpanProcessor({ exporter })] : [] });
  const meters = new MeterProvider({ resource, readers: reader ? [reader] : [] });
  const writeLine = write ?? ((line: string) => { process.stdout.write(`${line}\n`); });
  const otlpLogs = logs === 'otlp' ? createOtlpLogExporter({ env, serviceName, fetch: logFetch }) : undefined;
  return {
    tracer: tracers.getTracer('@rift/api'),
    meter: meters.getMeter('@rift/api'),
    write: otlpLogs ? (line: string) => { writeLine(line); otlpLogs.enqueue(line); } : writeLine,
    flush: async () => { await Promise.all([tracers.forceFlush(), meters.forceFlush(), otlpLogs?.flush()]); },
    shutdown: async () => { await Promise.all([tracers.shutdown(), meters.shutdown(), otlpLogs?.shutdown()]); },
  };
}

export type Telemetry = ReturnType<typeof initTelemetry>;
