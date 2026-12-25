// Redaction audit metrics dashboard (E14.R3, #83): aggregates committed AuditRows into
// failure rates, alert status, region-kind totals, and UTC time buckets. Pure + injected port.

import type { AuditRow, RegionKind } from './worker.ts';

export type AlertStatus = 'no_data' | 'ok' | 'warn' | 'alert';
export type BucketSize = 'hour' | 'day';
export type AuditTimeBucket = { bucketStart: string; total: number; passed: number; failed: number; failureRate: number };
export type AuditMetrics = {
  total: number;
  passed: number;
  failed: number;
  failureRate: number | null;
  status: AlertStatus;
  regionTotals: Record<RegionKind, number>;
  avgRegionsPerProof: number | null;
  buckets: AuditTimeBucket[];
};
export type AuditDashboardOptions = { from: Date; to: Date; bucket?: BucketSize; warnRate?: number; alertRate?: number };
export interface AuditRowSource { listRows(from: Date, to: Date): Promise<readonly AuditRow[]> }
export type AuditMetricsDashboard = AuditMetrics & {
  window: { from: string; to: string };
  thresholds: { warnRate: number; alertRate: number };
};

export const DEFAULT_WARN_RATE = 0.02;
export const DEFAULT_ALERT_RATE = 0.05;
const KINDS: readonly RegionKind[] = ['face', 'text', 'screen', 'document'];

// Read-only PostgreSQL query for the Postgres AuditRowSource adapter (metadata only, no frames/PII).
export const AUDIT_METRICS_SQL = `SELECT proof_id AS "proofId", verdict, region_count AS "regionCount",
  region_kinds AS "regionKinds", occurred_at AS ts
FROM redaction_audit_rows
WHERE occurred_at >= $1 AND occurred_at <= $2
ORDER BY occurred_at ASC`;

export function evaluateAlertStatus(rate: number | null, warnRate = DEFAULT_WARN_RATE, alertRate = DEFAULT_ALERT_RATE): AlertStatus {
  if (!(warnRate >= 0 && alertRate >= warnRate && alertRate <= 1)) {
    throw new RangeError(`Invalid thresholds: warnRate=${warnRate}, alertRate=${alertRate}`);
  }
  if (rate === null) return 'no_data';
  if (rate >= alertRate) return 'alert';
  return rate >= warnRate ? 'warn' : 'ok';
}

export function bucketKey(isoTs: string, bucket: BucketSize): string {
  const d = new Date(isoTs);
  if (!Number.isFinite(d.getTime())) throw new RangeError(`Invalid timestamp: ${isoTs}`);
  d.setUTCMinutes(0, 0, 0);
  if (bucket === 'day') d.setUTCHours(0);
  return d.toISOString();
}

function regionTotalsOf(rows: readonly AuditRow[]): Record<RegionKind, number> {
  const totals: Record<RegionKind, number> = { face: 0, text: 0, screen: 0, document: 0 };
  for (const row of rows) for (const k of KINDS) totals[k] += row.regionKinds[k] ?? 0;
  return totals;
}

/** Pass/fail counts per UTC hour or day, oldest first. */
function timeBuckets(rows: readonly AuditRow[], bucket: BucketSize): AuditTimeBucket[] {
  const byBucket = new Map<string, { total: number; passed: number; failed: number }>();
  for (const row of rows) {
    const key = bucketKey(row.ts, bucket);
    const b = byBucket.get(key) ?? { total: 0, passed: 0, failed: 0 };
    b.total++;
    if (row.verdict === 'failed') b.failed++;
    else b.passed++;
    byBucket.set(key, b);
  }
  return [...byBucket.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([bucketStart, b]) => ({ bucketStart, ...b, failureRate: b.failed / b.total }));
}

export function computeAuditMetrics(
  rows: readonly AuditRow[],
  opts: { bucket?: BucketSize | undefined; warnRate?: number; alertRate?: number } = {},
): AuditMetrics {
  const bucket = opts.bucket ?? 'hour';
  const warnRate = opts.warnRate ?? DEFAULT_WARN_RATE;
  const alertRate = opts.alertRate ?? DEFAULT_ALERT_RATE;
  const regionTotals = regionTotalsOf(rows);
  const failed = rows.filter((r) => r.verdict === 'failed').length;
  const totalRegions = rows.reduce((sum, r) => sum + r.regionCount, 0);

  const total = rows.length, passed = total - failed;
  const failureRate = total === 0 ? null : failed / total;
  const buckets = timeBuckets(rows, bucket);

  return {
    total, passed, failed, failureRate, status: evaluateAlertStatus(failureRate, warnRate, alertRate),
    regionTotals, avgRegionsPerProof: total === 0 ? null : totalRegions / total, buckets,
  };
}

export async function buildAuditDashboard(source: AuditRowSource, opts: AuditDashboardOptions): Promise<AuditMetricsDashboard> {
  if (!(opts.from.getTime() <= opts.to.getTime())) throw new RangeError('Dashboard window start must be <= end');
  const warnRate = opts.warnRate ?? DEFAULT_WARN_RATE;
  const alertRate = opts.alertRate ?? DEFAULT_ALERT_RATE;
  evaluateAlertStatus(null, warnRate, alertRate);
  const rows = await source.listRows(opts.from, opts.to);
  return {
    window: { from: opts.from.toISOString(), to: opts.to.toISOString() },
    thresholds: { warnRate, alertRate },
    ...computeAuditMetrics(rows, { bucket: opts.bucket, warnRate, alertRate }),
  };
}
