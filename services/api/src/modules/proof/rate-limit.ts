export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };
/** Per-user rate limiter for AI routes (returns 429 with Retry-After). */
export interface RateLimiter { allow(userId: string): RateLimitResult; }

export function createMemoryRateLimiter(opts: { limit: number; windowMs: number; now: () => number }): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    allow(userId) {
      const t = opts.now(), kept = (hits.get(userId) ?? []).filter((ts) => t - ts < opts.windowMs);
      if (kept.length >= opts.limit) {
        hits.set(userId, kept);
        return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((opts.windowMs - (t - (kept[0] ?? t))) / 1000)) };
      }
      kept.push(t);
      hits.set(userId, kept);
      return { ok: true };
    },
  };
}
