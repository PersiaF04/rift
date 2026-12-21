// Journey SLOs on p99 latency with multi-window burn-rate alerts (E17.R2, #93).
// Targets, denominators and thresholds match docs/prd/slos.md (28-day window).

export type JourneyId = 'open_rift' | 'submit_proof' | 'proof_verdict' | 'rank_up' | 'leaderboard_rota_freshness';
export type AlertSeverity = 'ok' | 'ticket' | 'page';
export type BurnRule = 'fast_burn' | 'slow_burn' | 'drift';
export type SampleOutcome = 'excluded' | 'good' | 'pending_verification' | 'failed';

export interface JourneySlo {
  readonly journey: JourneyId;
  readonly p99TargetMs: number;
  readonly objective: number;
  readonly windowDays: 28;
}

export interface WindowCounts {
  readonly bad: number;
  readonly total: number;
  readonly pending?: number;
}

export interface RequestSample { readonly statusCode: number; readonly durationMs: number; readonly route?: string; readonly offline?: boolean; readonly pendingVerification?: boolean; }

export interface BurnWindows {
  readonly fastLong: WindowCounts;  // 1h
  readonly fastShort: WindowCounts; // 5m
  readonly slowLong: WindowCounts;  // 6h
  readonly slowShort: WindowCounts; // 30m
  readonly driftLong?: WindowCounts;  // 3d
  readonly driftShort?: WindowCounts; // 6h
}

export interface BurnEvaluation {
  readonly severity: AlertSeverity;
  readonly rule: BurnRule | null;
  readonly fastLong: number;
  readonly fastShort: number;
  readonly slowLong: number;
  readonly slowShort: number;
  readonly driftLong: number;
  readonly driftShort: number;
}

export interface PendingSpikeEvaluation { readonly severity: 'ok' | 'page'; readonly longRate: number; readonly shortRate: number; }

export interface JourneySloStatus extends BurnEvaluation {
  readonly journey: JourneyId;
  readonly p99Ms: number | null;
  readonly p99TargetMs: number;
  readonly p99Met: boolean;
}

export interface SloAlert { readonly journey: JourneyId; readonly severity: 'ticket' | 'page'; readonly rule: BurnRule | 'pending_spike'; readonly summary: string; }

export const BURN_THRESHOLDS = { fast: 14.4, slow: 6, drift: 1, pendingSpikeRate: 0.05 } as const;

const EXCLUDED_STATUSES = new Set([400, 401, 403, 404, 409, 422, 429]);
const EXCLUDED_ROUTES = new Set(['/healthz', '/readyz']);

export const JOURNEY_SLOS: readonly JourneySlo[] = [
  { journey: 'open_rift', p99TargetMs: 1500, objective: 0.995, windowDays: 28 },
  { journey: 'submit_proof', p99TargetMs: 2000, objective: 0.999, windowDays: 28 },
  { journey: 'proof_verdict', p99TargetMs: 15000, objective: 0.99, windowDays: 28 },
  { journey: 'rank_up', p99TargetMs: 1000, objective: 0.999, windowDays: 28 },
  { journey: 'leaderboard_rota_freshness', p99TargetMs: 5000, objective: 0.995, windowDays: 28 },
];

/** Nearest-rank p99 latency in milliseconds, or null when no valid samples exist. */
export function p99(samplesMs: readonly number[]): number | null {
  const valid = samplesMs.filter((n) => Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const idx = Math.max(0, Math.ceil(0.99 * valid.length) - 1);
  return valid[idx];
}

/** Excludes client 4xx, 429 load shedding, health probes and offline replay (docs/prd/slos.md). */
export function isEligibleRequest(sample: RequestSample): boolean {
  if (sample.offline) return false;
  if (sample.route !== undefined && EXCLUDED_ROUTES.has(sample.route)) return false;
  return !EXCLUDED_STATUSES.has(sample.statusCode);
}

/** Classifies a request into excluded, pending_verification, failed, or good. */
export function classifySample(slo: JourneySlo, sample: RequestSample): SampleOutcome {
  if (!isEligibleRequest(sample)) return 'excluded';
  if (sample.pendingVerification) return 'pending_verification';
  const badLatency = !Number.isFinite(sample.durationMs) || sample.durationMs < 0 || sample.durationMs > slo.p99TargetMs;
  return sample.statusCode >= 500 || badLatency ? 'failed' : 'good';
}

export function summarizeWindow(slo: JourneySlo, samples: readonly RequestSample[]): WindowCounts {
  let bad = 0;
  let total = 0;
  let pending = 0;
  for (const s of samples) {
    const outcome = classifySample(slo, s);
    if (outcome === 'excluded') continue;
    total += 1;
    if (outcome === 'failed') bad += 1;
    else if (outcome === 'pending_verification') pending += 1;
  }
  return { bad, total, pending };
}

/** Error-budget burn rate: (bad / total) / (1 - objective). Returns 0 when total <= 0. */
export function burnRate(counts: WindowCounts, objective: number): number {
  if (!(objective > 0 && objective < 1)) throw new RangeError('objective must be in (0, 1)');
  if (counts.total <= 0) return 0;
  const bad = Math.max(0, counts.bad);
  return (bad / counts.total) / (1 - objective);
}

const rateOf = (w: WindowCounts | undefined, objective: number): number => (w ? burnRate(w, objective) : 0);
const pendingRatio = (w: WindowCounts): number => (w.total > 0 ? Math.max(0, w.pending ?? 0) / w.total : 0);

function pickBurnRule(fastLong: number, fastShort: number, slowLong: number, slowShort: number, driftLong: number, driftShort: number): { severity: AlertSeverity; rule: BurnRule | null } {
  if (fastLong >= BURN_THRESHOLDS.fast && fastShort >= BURN_THRESHOLDS.fast) return { severity: 'page', rule: 'fast_burn' };
  if (slowLong >= BURN_THRESHOLDS.slow && slowShort >= BURN_THRESHOLDS.slow) return { severity: 'page', rule: 'slow_burn' };
  if (driftLong >= BURN_THRESHOLDS.drift && driftShort >= BURN_THRESHOLDS.drift) return { severity: 'ticket', rule: 'drift' };
  return { severity: 'ok', rule: null };
}

/** Multi-window burn-rate alert: requires both long and short windows to breach. */
export function evaluateBurnAlert(slo: JourneySlo, windows: BurnWindows): BurnEvaluation {
  const fastLong = burnRate(windows.fastLong, slo.objective);
  const fastShort = burnRate(windows.fastShort, slo.objective);
  const slowLong = burnRate(windows.slowLong, slo.objective);
  const slowShort = burnRate(windows.slowShort, slo.objective);
  const driftLong = rateOf(windows.driftLong, slo.objective);
  const driftShort = rateOf(windows.driftShort, slo.objective);
  const { severity, rule } = pickBurnRule(fastLong, fastShort, slowLong, slowShort, driftLong, driftShort);
  return { severity, rule, fastLong, fastShort, slowLong, slowShort, driftLong, driftShort };
}

/** Dedicated pending-verification spike alert (> 5% pending over 15m and 5m). */
export function evaluatePendingSpikeAlert(longWindow: WindowCounts, shortWindow: WindowCounts): PendingSpikeEvaluation {
  const longRate = pendingRatio(longWindow);
  const shortRate = pendingRatio(shortWindow);
  const firing = longRate > BURN_THRESHOLDS.pendingSpikeRate && shortRate > BURN_THRESHOLDS.pendingSpikeRate;
  return { severity: firing ? 'page' : 'ok', longRate, shortRate };
}

export function evaluateJourneySlo(
  slo: JourneySlo,
  samplesMs: readonly number[],
  windows: BurnWindows,
): JourneySloStatus {
  const p99Ms = p99(samplesMs);
  const alert = evaluateBurnAlert(slo, windows);
  return {
    journey: slo.journey,
    p99Ms,
    p99TargetMs: slo.p99TargetMs,
    p99Met: p99Ms === null || p99Ms <= slo.p99TargetMs,
    ...alert,
  };
}

/** Emits firing burn-rate and pending-spike alerts to an injected alert sink. */
export function dispatchSloAlerts(
  statuses: readonly JourneySloStatus[],
  onAlert: (alert: SloAlert) => void,
  pendingWindows?: { readonly longWindow: WindowCounts; readonly shortWindow: WindowCounts },
): SloAlert[] {
  const fired: SloAlert[] = [];
  for (const s of statuses) {
    if (s.severity === 'ok' || s.rule === null) continue;
    const alert: SloAlert = { journey: s.journey, severity: s.severity, rule: s.rule, summary: `${s.journey} ${s.rule}` };
    fired.push(alert);
    onAlert(alert);
  }
  if (pendingWindows) {
    const spike = evaluatePendingSpikeAlert(pendingWindows.longWindow, pendingWindows.shortWindow);
    if (spike.severity === 'page') {
      const alert: SloAlert = { journey: 'proof_verdict', severity: 'page', rule: 'pending_spike', summary: 'proof_verdict pending_spike' };
      fired.push(alert);
      onAlert(alert);
    }
  }
  return fired;
}
