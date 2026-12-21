export type BreakerState = 'closed' | 'open' | 'half_open';
export type BreakerConfig = { failureThreshold: number; cooldownMs: number; now: () => number };

export interface CircuitBreaker {
  state(): BreakerState;
  /** Returns an admission generation token, or null when the breaker blocks the call. */
  allow(): number | null;
  onSuccess(token?: number): void;
  onFailure(token?: number): void;
}

/** Per-vendor circuit breaker: closed -> open after N failures -> half_open after cooldown (1 probe). */
export function createCircuitBreaker(cfg: BreakerConfig): CircuitBreaker {
  let failures = 0, openedAt: number | null = null, probing = false, gen = 0;
  const state = (): BreakerState => {
    if (openedAt === null) return 'closed';
    return cfg.now() - openedAt >= cfg.cooldownMs ? 'half_open' : 'open';
  };
  return {
    state,
    allow() {
      const s = state();
      if (s === 'closed') return gen;
      if (s === 'open' || probing) return null;
      probing = true;
      return ++gen;
    },
    onSuccess(token) {
      if (token !== undefined && token !== gen) return;
      if (openedAt !== null) gen++;
      failures = 0; openedAt = null; probing = false;
    },
    onFailure(token) {
      if (token !== undefined && token !== gen) return;
      const s = state();
      if (s === 'half_open' || ++failures >= cfg.failureThreshold) {
        openedAt = cfg.now(); probing = false; gen++;
      }
    },
  };
}
