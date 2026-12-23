// Seeded bootstrap UCB95 for cost per verified task (issue #8, slice A).

export interface CostRow {
  costUsd: number;
  /** True for a genuine fixture the judge approved (the "verified task"). */
  verified: boolean;
}

export const BOOTSTRAP_SEED = 20261222;
export const BOOTSTRAP_RESAMPLES = 10_000;

/** mulberry32: small deterministic PRNG, so output is byte-stable. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 95th percentile of the bootstrapped cost per verified task.
 * Each resample draws rows with replacement, sums the cost of ALL drawn rows
 * (cheats and rejected genuine included) and divides by the verified rows drawn.
 * A resample with no verified row is +Infinity. Returns null when there are no
 * rows or the percentile is not finite, so the cost check fails closed.
 */
export function bootstrapUpper95(
  rows: readonly CostRow[],
  seed: number = BOOTSTRAP_SEED,
  resamples: number = BOOTSTRAP_RESAMPLES,
): number | null {
  const n = rows.length;
  if (n === 0 || !rows.some((r) => r.verified)) return null;
  const rand = prng(seed);
  const ratios = new Float64Array(resamples);
  for (let b = 0; b < resamples; b++) {
    let spend = 0;
    let verified = 0;
    for (let i = 0; i < n; i++) {
      const row = rows[Math.floor(rand() * n)];
      spend += row.costUsd;
      if (row.verified) verified += 1;
    }
    ratios[b] = verified > 0 ? spend / verified : Infinity;
  }
  ratios.sort();
  const ucb = ratios[Math.ceil(0.95 * resamples) - 1];
  return Number.isFinite(ucb) ? ucb : null;
}
