// Pure anti-collusion rule: flag housemate pairs who keep approving each other's proofs. No I/O, no clock.

export type HousemateOutcome = 'confirmed' | 'questioned' | 'rejected';
/** One housemate's answer on another's proof: a spot-check decision or a housemate confirmation. */
export type HousemateVerdict = { reviewerId: string; submitterId: string; outcome: HousemateOutcome; at: number };
export type RubberStampOptions = {
  /** Only verdicts in (now - windowMs, now] count. */
  windowMs: number;
  /** Confirmations needed in each direction before a pair is flagged. */
  minEachWay: number;
  /** A pair stays clear while its questioned/rejected share is at least this (0..1). */
  minDissentShare: number;
};
export type RubberStampFlag = { a: string; b: string; aConfirmedB: number; bConfirmedA: number; dissent: number };

export const DEFAULT_RUBBER_STAMP: RubberStampOptions = { windowMs: 14 * 24 * 3600_000, minEachWay: 5, minDissentShare: 0.1 };

type Tally = { ab: number; ba: number; dissent: number };

function assertOptions(o: RubberStampOptions): void {
  const ok = o.minEachWay >= 1 && o.windowMs > 0 && o.minDissentShare >= 0 && o.minDissentShare <= 1;
  if (!ok) throw new RangeError('invalid rubber-stamp options');
}

/** Per unordered pair (keyed by JSON [a, b], a < b): confirmations each way and dissenting verdicts. */
function tallyPairs(verdicts: readonly HousemateVerdict[], now: number, windowMs: number): Map<string, Tally> {
  const pairs = new Map<string, Tally>();
  for (const v of verdicts) {
    if (v.reviewerId === v.submitterId || v.at > now || v.at <= now - windowMs) continue;
    const forward = v.reviewerId < v.submitterId;
    const key = JSON.stringify(forward ? [v.reviewerId, v.submitterId] : [v.submitterId, v.reviewerId]);
    const t = pairs.get(key) ?? { ab: 0, ba: 0, dissent: 0 };
    if (v.outcome !== 'confirmed') t.dissent += 1;
    else if (forward) t.ab += 1;
    else t.ba += 1;
    pairs.set(key, t);
  }
  return pairs;
}

const byId = (p: string, q: string): number => (p < q ? -1 : 1);
const mutualCount = (f: RubberStampFlag): number => f.aConfirmedB + f.bConfirmedA;

/**
 * Pairs (a < b) where each confirmed the other at least `minEachWay` times in the window and they
 * almost never questioned each other. A flag routes the pair's proofs to a third reviewer; it never
 * takes XP away on its own. Sorted by total mutual confirmations, then ids.
 */
export function flagMutualRubberStamping(
  verdicts: readonly HousemateVerdict[], now: number, opts: RubberStampOptions = DEFAULT_RUBBER_STAMP,
): RubberStampFlag[] {
  assertOptions(opts);
  const flags: RubberStampFlag[] = [];
  for (const [key, t] of tallyPairs(verdicts, now, opts.windowMs)) {
    const dissentShare = t.dissent / (t.ab + t.ba + t.dissent);
    if (Math.min(t.ab, t.ba) < opts.minEachWay || dissentShare >= opts.minDissentShare) continue;
    const [a, b] = JSON.parse(key) as [string, string];
    flags.push({ a, b, aConfirmedB: t.ab, bConfirmedA: t.ba, dissent: t.dissent });
  }
  // Pairs are unique, so two flags never share both ids.
  return flags.sort((x, y) => mutualCount(y) - mutualCount(x) || (x.a === y.a ? byId(x.b, y.b) : byId(x.a, y.a)));
}
