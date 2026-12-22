// Install-to-first-clear stopwatch for the usability pass (#23). In-memory and local only:
// nothing is persisted or uploaded, so process death mid-tutorial resets the clock.
export const FIRST_CLEAR_BUDGET_MS = 120_000;

export interface FirstClearTimer {
  start(): void;
  stop(): number | undefined;
  elapsed(): number | undefined;
}

export function createFirstClearTimer(now: () => number): FirstClearTimer {
  let began: number | undefined;
  let took: number | undefined;
  return {
    start() { began ??= now(); },
    stop() {
      if (began === undefined) return undefined;
      took ??= now() - began;
      return took;
    },
    elapsed: () => took ?? (began === undefined ? undefined : now() - began),
  };
}

export function median(xs: readonly number[]): number | undefined {
  if (xs.length === 0) return undefined;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const withinBudget = (ms: number): boolean => ms < FIRST_CLEAR_BUDGET_MS;

// One timer per app run. Welcome or Tutorial (via Skip) starts it; a sealed proof stops it.
export const firstClearTimer = createFirstClearTimer(() => Date.now());
