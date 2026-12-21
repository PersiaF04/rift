export type Journey = 'open_rift' | 'submit_proof' | 'rank_up';
export type AlertSeverity = 'page' | 'ticket';

export interface JourneySlo {
  journey: Journey;
  target: number; // e.g. 0.99 -> 1% error budget
  p99LatencyMs: number;
  windowDays: number;
}

export interface BurnRateRule {
  name: string;
  severity: AlertSeverity;
  longWindowMs: number;
  shortWindowMs: number;
  burnRate: number;
}

export interface JourneySample {
  journey: Journey;
  atMs: number;
  durationMs: number;
  ok: boolean;
}

export interface WindowSummary {
  total: number;
  bad: number;
  errorRate: number;
  burnRate: number;
  p99Ms: number | null;
}

export interface BurnRateAlert {
  journey: Journey;
  rule: string;
  severity: AlertSeverity;
  threshold: number;
  longBurnRate: number;
  shortBurnRate: number;
  longP99Ms: number | null;
  shortP99Ms: number | null;
  atMs: number;
}

const MIN = 60_000;
const HOUR = 60 * MIN;

export const JOURNEY_SLOS: readonly JourneySlo[] = [
  { journey: 'open_rift', target: 0.99, p99LatencyMs: 500, windowDays: 30 },
  { journey: 'submit_proof', target: 0.99, p99LatencyMs: 2000, windowDays: 30 },
  { journey: 'rank_up', target: 0.99, p99LatencyMs: 1000, windowDays: 30 },
];

// SRE Workbook Ch. 5 multi-window, multi-burn-rate rules (30-day budget).
export const BURN_RATE_RULES: readonly BurnRateRule[] = [
  { name: 'fast_page', severity: 'page', longWindowMs: 1 * HOUR, shortWindowMs: 5 * MIN, burnRate: 14.4 },
  { name: 'slow_page', severity: 'page', longWindowMs: 6 * HOUR, shortWindowMs: 30 * MIN, burnRate: 6 },
  { name: 'slow_ticket', severity: 'ticket', longWindowMs: 72 * HOUR, shortWindowMs: 6 * HOUR, burnRate: 1 },
];

export function p99(durationsMs: readonly number[]): number | null {
  if (durationsMs.length === 0) return null;
  const sorted = [...durationsMs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.99) - 1)];
}

export function evaluateWindow(slo: JourneySlo, samples: readonly JourneySample[], nowMs: number, windowMs: number): WindowSummary {
  if (slo.target <= 0 || slo.target >= 1) throw new RangeError(`invalid SLO target: ${slo.target}`);
  const startMs = nowMs - windowMs;
  const inWindow = samples.filter((s) => s.journey === slo.journey && s.atMs > startMs && s.atMs <= nowMs);
  if (inWindow.length === 0) return { total: 0, bad: 0, errorRate: 0, burnRate: 0, p99Ms: null };
  const bad = inWindow.filter((s) => !s.ok || s.durationMs > slo.p99LatencyMs).length;
  const errorRate = bad / inWindow.length;
  return { total: inWindow.length, bad, errorRate, burnRate: errorRate / (1 - slo.target), p99Ms: p99(inWindow.map((s) => s.durationMs)) };
}

export function evaluateJourneySlo(
  slo: JourneySlo,
  samples: readonly JourneySample[],
  nowMs: number,
  rules: readonly BurnRateRule[] = BURN_RATE_RULES,
): BurnRateAlert[] {
  return rules.flatMap((rule) => {
    const longW = evaluateWindow(slo, samples, nowMs, rule.longWindowMs);
    const shortW = evaluateWindow(slo, samples, nowMs, rule.shortWindowMs);
    if (longW.total === 0 || shortW.total === 0 || longW.burnRate < rule.burnRate || shortW.burnRate < rule.burnRate) return [];
    return [{
      journey: slo.journey, rule: rule.name, severity: rule.severity, threshold: rule.burnRate,
      longBurnRate: longW.burnRate, shortBurnRate: shortW.burnRate,
      longP99Ms: longW.p99Ms, shortP99Ms: shortW.p99Ms, atMs: nowMs,
    }];
  });
}

export function checkAllSlos(
  samples: readonly JourneySample[],
  nowMs: number,
  notify: (alert: BurnRateAlert) => void = () => {},
  slos: readonly JourneySlo[] = JOURNEY_SLOS,
  rules: readonly BurnRateRule[] = BURN_RATE_RULES,
): BurnRateAlert[] {
  const alerts = slos.flatMap((slo) => evaluateJourneySlo(slo, samples, nowMs, rules));
  for (const alert of alerts) notify(alert);
  return alerts;
}
