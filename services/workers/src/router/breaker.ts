export type BreakerState = 'closed' | 'open' | 'half_open';
export type BreakerConfig = { failureThreshold: number; cooldownMs: number; now: () => number };

export interface CircuitBreaker {
  state(): BreakerState;
  allow(): boolean;
  onSuccess(): void;
  onFailure(): void;
}

/** Per-vendor circuit breaker: closed -> open after N failures -> half_open after cooldown (1 probe). */
export function createCircuitBreaker(cfg: BreakerConfig): CircuitBreaker {
  let failures = 0, openedAt: number | null = null, probing = false;
  const state = (): BreakerState => {
    if (openedAt === null) return 'closed';
    return cfg.now() - openedAt >= cfg.cooldownMs ? 'half_open' : 'open';
  };
  return {
    state,
    allow() {
      const s = state();
      if (s === 'closed') return true;
      if (s === 'open' || probing) return false;
      probing = true;
      return true;
    },
    onSuccess() { failures = 0; openedAt = null; probing = false; },
    onFailure() {
      const s = state();
      if (s === 'half_open' || ++failures >= cfg.failureThreshold) {
        openedAt = cfg.now();
        probing = false;
      }
    },
  };
}
