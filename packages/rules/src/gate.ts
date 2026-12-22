// The single definition of a verification-gate pass (issue #8, docs/prd/verification-gate.md).
// Pure: the proof-eval harness and the gate.json reader both call evaluateType.

export const CHEAT_KINDS = ['reused-photo', 'wrong-room', 'staged-before-after'] as const;
export type CheatKind = (typeof CHEAT_KINDS)[number];

/** Measured on qualifying fixtures only (study consent, pipeline provenance). */
export type GateMetrics = {
  genuine: number;
  cheats: number;
  cheatsByKind: Readonly<Record<CheatKind, number>>;
  falseApprovals: number;
  falseRejections: number;
  costUpperUsd: number | null; // 95% upper bound of cost per verified task; null when nothing was verified
};

export type GateThresholds = {
  status: 'proposed' | 'confirmed'; // only thresholds Persia confirmed in docs/decisions.md can open a gate
  maxFalseApprovalUpper: number; // Wilson UCB95 of false approvals / cheats
  maxFalseRejectionUpper: number; // Wilson UCB95 of false rejections / genuine
  maxCostUsd: number | null; // null: ceiling not set yet, so nothing passes
  minCheats: number;
  minGenuine: number;
  minCheatKindShare: number; // each cheat kind's share of cheats
};

export type GateDecision = { passed: boolean; reasons: string[] };

const Z95 = 1.959963984540054;

/** Two-sided 95% Wilson score upper bound of k successes in n trials; 1 when n is 0. */
export function wilsonUpper95(k: number, n: number): number {
  if (n <= 0) return 1;
  const p = k / n;
  const z2 = Z95 * Z95;
  const centre = p + z2 / (2 * n);
  const spread = Z95 * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return Math.min(1, (centre + spread) / (1 + z2 / n));
}

const finiteAtLeast = (v: unknown, min: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= min;

function thresholdReasons(t: GateThresholds): string[] {
  const reasons: string[] = [];
  if (t.status !== 'confirmed') reasons.push('thresholds_not_confirmed');
  if (t.maxCostUsd === null || !finiteAtLeast(t.maxCostUsd, 0)) reasons.push('cost_ceiling_unset');
  const numbers = [t.maxFalseApprovalUpper, t.maxFalseRejectionUpper, t.minCheats, t.minGenuine, t.minCheatKindShare];
  if (!numbers.every((v) => finiteAtLeast(v, 0))) reasons.push('thresholds_invalid');
  return reasons;
}

function sampleReasons(m: GateMetrics, t: GateThresholds): string[] {
  const reasons: string[] = [];
  if (!(m.cheats >= t.minCheats) || m.cheats <= 0) reasons.push('too_few_cheats');
  if (!(m.genuine >= t.minGenuine) || m.genuine <= 0) reasons.push('too_few_genuine');
  for (const kind of CHEAT_KINDS) {
    const share = m.cheats > 0 ? (m.cheatsByKind[kind] ?? 0) / m.cheats : 0;
    if (!(share >= t.minCheatKindShare) || share === 0) reasons.push(`cheat_mix_${kind}`);
  }
  return reasons;
}

function metricReasons(m: GateMetrics, t: GateThresholds): string[] {
  const reasons: string[] = [];
  if (!(wilsonUpper95(m.falseApprovals, m.cheats) <= t.maxFalseApprovalUpper)) reasons.push('false_approvals_too_high');
  if (!(wilsonUpper95(m.falseRejections, m.genuine) <= t.maxFalseRejectionUpper)) reasons.push('false_rejections_too_high');
  if (m.costUpperUsd === null || t.maxCostUsd === null || !(m.costUpperUsd <= t.maxCostUsd)) reasons.push('cost_too_high');
  return reasons;
}

/**
 * Fails closed: a task type passes only when every check holds. Any missing, invalid or
 * unconfirmed input adds a reason, and a type with reasons keeps housemate confirmation.
 */
export function evaluateType(m: GateMetrics, t: GateThresholds): GateDecision {
  const reasons = [...thresholdReasons(t), ...sampleReasons(m, t), ...metricReasons(m, t)];
  return { passed: reasons.length === 0, reasons };
}
