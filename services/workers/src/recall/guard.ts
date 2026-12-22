// Circuit breaker + timeout for one AI vendor (SRE 22). A failed, slow or open-circuit call
// resolves to { ok: false } so callers can hold the journey as pending instead of rejecting it.

export type GuardFailure = 'timeout' | 'vendor_error' | 'circuit_open';
export type Guarded<T> = { ok: true; value: T } | { ok: false; reason: GuardFailure };
import { createCircuitBreaker, type BreakerState } from '../router/breaker.ts';
export type { BreakerState };
export type GuardOptions = { timeoutMs: number; failureThreshold: number; cooldownMs: number; now: () => number };

export interface VendorGuard {
  run<T>(call: (signal: AbortSignal) => Promise<T>): Promise<Guarded<T>>;
  state(): BreakerState;
}

export function createVendorGuard(opts: GuardOptions): VendorGuard {
  const breaker = createCircuitBreaker({ failureThreshold: opts.failureThreshold, cooldownMs: opts.cooldownMs, now: opts.now });
  return {
    state: () => breaker.state(),
    async run(call) {
      const token = breaker.allow();
      if (token === null) return { ok: false, reason: 'circuit_open' };
      const ctrl = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => { ctrl.abort(); resolve('timeout'); }, opts.timeoutMs); });
      try {
        const res = await Promise.race([call(ctrl.signal).then((value) => ({ value })), timeout]);
        if (res === 'timeout') { breaker.onFailure(token); return { ok: false, reason: 'timeout' }; }
        breaker.onSuccess(token);
        return { ok: true, value: res.value };
      } catch {
        breaker.onFailure(token);
        return { ok: false, reason: 'vendor_error' };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
