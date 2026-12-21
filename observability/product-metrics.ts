/** Product metrics dashboard queries and runner for PRD success metrics and E19.R2 funnels. */

export interface Queryable { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }
export type TargetOp = '<' | '>=' | '==';
export type MetricUnit = 'seconds' | 'ratio' | 'usd';
export type MetricStatus = 'pass' | 'fail' | 'no_data';

export interface MetricTarget { op: TargetOp; value: number; unit: MetricUnit }
export interface MetricDef { id: string; prdMetric: string; source: string; target: MetricTarget; sql: string }
export interface FunnelDef { id: string; name: string; steps: readonly string[]; sql: string }
export interface MetricResult { id: string; prdMetric: string; value: number | null; target: MetricTarget; status: MetricStatus }
export interface FunnelStepResult { step: string; count: number; fromPrev: number | null; fromStart: number | null }
export interface FunnelResult { id: string; name: string; steps: FunnelStepResult[] }
export interface DashboardOptions { from: Date; to: Date; aiCostCeilingUsd?: number }
export interface ProductMetricsDashboard { window: { from: string; to: string }; metrics: MetricResult[]; funnels: FunnelResult[] }

/** Placeholder until #9 sets the per-WAP ceiling; callers override via opts.aiCostCeilingUsd. */
export const DEFAULT_AI_COST_CEILING_USD = 0.5;

const metric = (id: string, prdMetric: string, source: string, target: MetricTarget, sql: string): MetricDef =>
  ({ id, prdMetric, source, target, sql });

export const SUCCESS_METRICS: readonly MetricDef[] = [
  metric('install_to_first_clear_median_s', 'Time from install to first Rift cleared', 'analytics_events, proofs', { op: '<', value: 120, unit: 'seconds' },
    `SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (fc.cleared_at - e.occurred_at))) AS value
FROM analytics_events e
JOIN (SELECT player_id, MIN(cleared_at) AS cleared_at FROM proofs WHERE status = 'approved' GROUP BY player_id) fc
  ON fc.player_id = e.subject_id AND fc.cleared_at >= e.occurred_at
WHERE e.event_name = 'install' AND e.occurred_at >= $1 AND e.occurred_at < $2`),
  metric('day7_retention_rate', 'Day-7 retention (players with at least one cleared Rift)', 'proofs', { op: '>=', value: 0.35, unit: 'ratio' },
    `WITH cohort AS (
  SELECT player_id, MIN(cleared_at) AS first_clear FROM proofs WHERE status = 'approved'
  GROUP BY player_id HAVING MIN(cleared_at) >= $1 AND MIN(cleared_at) < ($2::timestamptz - INTERVAL '8 days')
)
SELECT COUNT(DISTINCT p.player_id)::double precision / NULLIF(COUNT(DISTINCT c.player_id), 0) AS value
FROM cohort c LEFT JOIN proofs p ON p.player_id = c.player_id AND p.status = 'approved'
  AND p.cleared_at >= c.first_clear + INTERVAL '7 days' AND p.cleared_at < c.first_clear + INTERVAL '8 days'`),
  metric('household_week2_rota_rate', 'Households with a rota running in week 2', 'households, rotas', { op: '>=', value: 0.5, unit: 'ratio' },
    `SELECT COUNT(DISTINCT r.household_id)::double precision / NULLIF(COUNT(DISTINCT h.id), 0) AS value
FROM households h LEFT JOIN rotas r
  ON r.household_id = h.id AND r.status = 'active'
  AND r.week_start >= h.created_at + INTERVAL '7 days' AND r.week_start < h.created_at + INTERVAL '14 days'
WHERE h.created_at >= $1 AND h.created_at < ($2::timestamptz - INTERVAL '14 days')`),
  metric('proof_false_approval_rate', 'Proof false-approval rate per gated task type', 'verification_gate_runs', { op: '<', value: 0.02, unit: 'ratio' },
    `SELECT MAX(false_approvals::double precision / NULLIF(cheat_fixtures, 0)) AS value
FROM verification_gate_runs WHERE gated = true AND run_at >= $1 AND run_at < $2`),
  metric('appeals_resolved_24h_rate', 'Appeals resolved within 24 h', 'appeals', { op: '>=', value: 0.95, unit: 'ratio' },
    `SELECT COUNT(*) FILTER (WHERE resolved_at IS NOT NULL AND resolved_at - created_at <= INTERVAL '24 hours')::double precision
  / NULLIF(COUNT(*), 0) AS value
FROM appeals WHERE created_at >= $1 AND created_at < $2`),
  metric('ten_second_test_pass_rate', '10-second test on every first screen', 'design_test_runs', { op: '==', value: 1, unit: 'ratio' },
    `SELECT AVG(CASE WHEN passed THEN 1.0 ELSE 0.0 END) AS value
FROM design_test_runs WHERE suite = '10s-first-screen' AND run_at >= $1 AND run_at < $2`),
  metric('crash_free_session_rate', 'Crash-free sessions', 'crash_sessions', { op: '>=', value: 0.995, unit: 'ratio' },
    `SELECT COUNT(*) FILTER (WHERE NOT crashed)::double precision / NULLIF(COUNT(*), 0) AS value
FROM crash_sessions WHERE started_at >= $1 AND started_at < $2`),
  metric('ai_cost_per_wap_usd', 'AI cost per weekly active player', 'ai_cost_ledger, proofs', { op: '<', value: DEFAULT_AI_COST_CEILING_USD, unit: 'usd' },
    `WITH active AS (
  SELECT date_trunc('week', cleared_at) AS wk, player_id FROM proofs WHERE cleared_at >= $1 AND cleared_at < $2
  UNION SELECT date_trunc('week', incurred_at) AS wk, player_id FROM ai_cost_ledger WHERE incurred_at >= $1 AND incurred_at < $2
), spend AS (SELECT COALESCE(SUM(cost_usd), 0)::double precision AS usd FROM ai_cost_ledger WHERE incurred_at >= $1 AND incurred_at < $2)
SELECT spend.usd / NULLIF((SELECT COUNT(*) FROM active)::double precision, 0) AS value FROM spend`),
];

const funnelSql = (steps: readonly string[]): string => {
  const ctes = steps.map((s, i) =>
    i === 0
      ? `s0 AS (SELECT subject_id, MIN(occurred_at) AS at FROM analytics_events WHERE event_name = '${s}' AND occurred_at >= $1 AND occurred_at < $2 GROUP BY subject_id)`
      : `s${i} AS (SELECT e.subject_id, MIN(e.occurred_at) AS at FROM analytics_events e JOIN s${i - 1} p ON p.subject_id = e.subject_id AND e.occurred_at >= p.at WHERE e.event_name = '${s}' AND e.occurred_at < $2 GROUP BY e.subject_id)`,
  );
  return `WITH ${ctes.join(',\n')}\n${steps.map((s, i) => `SELECT '${s}' AS step, COUNT(*)::integer AS count FROM s${i}`).join('\nUNION ALL ')}`;
};

export const FUNNELS: readonly FunnelDef[] = [
  { id: 'install_to_first_clear', name: 'Install to first clear', steps: ['install', 'onboarding_complete', 'first_rift_cleared'] },
  { id: 'household_to_week2_rota', name: 'Household creation to week-2 rota', steps: ['household_created', 'rota_generated', 'week2_rota_active'] },
  { id: 'paywall_to_subscription', name: 'Paywall views to subscription', steps: ['paywall_viewed', 'checkout_started', 'subscription_active'] },
].map((f) => ({ ...f, sql: funnelSql(f.steps) }));

const toNumber = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : Number.NaN;
  return Number.isFinite(n) ? n : null;
};

export function evaluateTarget(value: number | null, target: MetricTarget): MetricStatus {
  if (value === null || !Number.isFinite(value)) return 'no_data';
  if (target.op === '<') return value < target.value ? 'pass' : 'fail';
  return (target.op === '>=' ? value >= target.value : value === target.value) ? 'pass' : 'fail';
}

export function computeFunnel(def: FunnelDef, rows: Record<string, unknown>[]): FunnelResult {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const c = toNumber(r.count);
    if (typeof r.step === 'string' && c !== null && c >= 0) counts.set(r.step, c);
  }
  const start = counts.get(def.steps[0]) ?? 0;
  let prev = start;
  const steps = def.steps.map((step, i) => {
    const count = counts.get(step) ?? 0;
    const fromPrev = i === 0 ? (count > 0 ? 1 : null) : prev > 0 ? count / prev : null;
    const fromStart = start > 0 ? count / start : null;
    prev = count;
    return { step, count, fromPrev, fromStart };
  });
  return { id: def.id, name: def.name, steps };
}

export async function buildDashboard(db: Queryable, opts: DashboardOptions): Promise<ProductMetricsDashboard> {
  const from = opts.from.toISOString();
  const to = opts.to.toISOString();
  if (!(opts.from.getTime() < opts.to.getTime())) throw new RangeError('window requires from < to');
  const ceiling = opts.aiCostCeilingUsd ?? DEFAULT_AI_COST_CEILING_USD;
  if (!Number.isFinite(ceiling) || ceiling <= 0) throw new RangeError('aiCostCeilingUsd must be positive');
  const params = [from, to];
  const metrics = await Promise.all(SUCCESS_METRICS.map(async (m) => {
    const target = m.id === 'ai_cost_per_wap_usd' ? { ...m.target, value: ceiling } : m.target;
    const value = toNumber((await db.query(m.sql, params)).rows[0]?.value);
    return { id: m.id, prdMetric: m.prdMetric, value, target, status: evaluateTarget(value, target) };
  }));
  const funnels = await Promise.all(FUNNELS.map(async (f) => computeFunnel(f, (await db.query(f.sql, params)).rows)));
  return { window: { from, to }, metrics, funnels };
}
