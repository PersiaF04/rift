// Journey SLOs on p99 latency with multi-window burn-rate alerts (E17.R2, #92).
// Burn thresholds follow Google SRE Workbook ch. 5:
//   fast burn (page):   2% of 30d budget in 1h (14.4x) confirmed on 5m
//   slow burn (ticket): 5% of 30d budget in 6h (6.0x) confirmed on 30m

export type JourneyId = 'open_rift' | 'submit_proof' | 'rank_up';
export type AlertSeverity = 'ok' | 'ticket' | 'page';

export interface JourneySlo {
  readonly journey: JourneyId;
  readonly p99TargetMs: number;
  readonly objective: number;
  readonly windowDays: number;
}

export interface WindowCounts {
  readonly bad: number;
  readonly total: number;
}

export interface BurnWindows {
  readonly fastLong: WindowCounts;  // 1h
  readonly fastShort: WindowCounts; // 5m
  readonly slowLong: WindowCounts;  // 6h
  readonly slowShort: WindowCounts; // 30m
}

export interface BurnEvaluation {
  readonly severity: AlertSeverity;
  readonly fastLong: number;
  readonly fastShort: number;
  readonly slowLong: number;
  readonly slowShort: number;
}

export interface JourneySloStatus extends BurnEvaluation {
  readonly journey: JourneyId;
  readonly p99Ms: number | null;
  readonly p99TargetMs: number;
  readonly p99Met: boolean;
}

export const BURN_THRESHOLDS = { fast: 14.4, slow: 6 } as const;

export const JOURNEY_SLOS: readonly JourneySlo[] = [
  { journey: 'open_rift', p99TargetMs: 500, objective: 0.999, windowDays: 30 },
  { journey: 'submit_proof', p99TargetMs: 2000, objective: 0.999, windowDays: 30 },
  { journey: 'rank_up', p99TargetMs: 1000, objective: 0.999, windowDays: 30 },
];

/** Nearest-rank p99 latency in milliseconds, or null when no valid samples exist. */
export function p99(samplesMs: readonly number[]): number | null {
  const valid = samplesMs.filter((n) => Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const idx = Math.max(0, Math.ceil(0.99 * valid.length) - 1);
  return valid[idx];
}

/** Error-budget burn rate: (bad / total) / (1 - objective). Returns 0 when total <= 0. */
export function burnRate(counts: WindowCounts, objective: number): number {
  if (!(objective > 0 && objective < 1)) throw new RangeError('objective must be in (0, 1)');
  if (counts.total <= 0) return 0;
  const bad = Math.max(0, counts.bad);
  return (bad / counts.total) / (1 - objective);
}

/** Multi-window burn-rate alert: requires both long and short windows to breach. */
export function evaluateBurnAlert(slo: JourneySlo, windows: BurnWindows): BurnEvaluation {
  const fastLong = burnRate(windows.fastLong, slo.objective);
  const fastShort = burnRate(windows.fastShort, slo.objective);
  const slowLong = burnRate(windows.slowLong, slo.objective);
  const slowShort = burnRate(windows.slowShort, slo.objective);
  const severity: AlertSeverity =
    fastLong >= BURN_THRESHOLDS.fast && fastShort >= BURN_THRESHOLDS.fast ? 'page'
      : slowLong >= BURN_THRESHOLDS.slow && slowShort >= BURN_THRESHOLDS.slow ? 'ticket'
        : 'ok';
  return { severity, fastLong, fastShort, slowLong, slowShort };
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
