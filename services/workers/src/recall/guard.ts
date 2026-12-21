// Circuit breaker + timeout for one AI vendor (SRE 22). A failed, slow or open-circuit call
// resolves to { ok: false } so callers can hold the journey as pending instead of rejecting it.

export type GuardFailure = 'timeout' | 'vendor_error' | 'circuit_open';
export type Guarded<T> = { ok: true; value: T } | { ok: false; reason: GuardFailure };
export type BreakerState = 'closed' | 'open' | 'half_open';
export type GuardOptions = { timeoutMs: number; failureThreshold: number; cooldownMs: number; now: () => number };

export interface VendorGuard {
  run<T>(call: (signal: AbortSignal) => Promise<T>): Promise<Guarded<T>>;
  state(): BreakerState;
}

export function createVendorGuard(opts: GuardOptions): VendorGuard {
  let failures = 0, openedAt = 0, probing = false;
  let mode: BreakerState = 'closed';
  const current = (): BreakerState => (mode === 'open' && opts.now() - openedAt >= opts.cooldownMs ? 'half_open' : mode);
  const fail = () => {
    failures += 1;
    if (mode !== 'closed' || failures >= opts.failureThreshold) { mode = 'open'; openedAt = opts.now(); }
  };
  return {
    state: current,
    async run(call) {
      const s = current();
      if (s === 'open' || (s === 'half_open' && probing)) return { ok: false, reason: 'circuit_open' };
      if (s === 'half_open') { probing = true; mode = 'half_open'; }
      const ctrl = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => { ctrl.abort(); resolve('timeout'); }, opts.timeoutMs); });
      try {
        const res = await Promise.race([call(ctrl.signal).then((value) => ({ value })), timeout]);
        if (res === 'timeout') { fail(); return { ok: false, reason: 'timeout' }; }
        failures = 0; mode = 'closed';
        return { ok: true, value: res.value };
      } catch {
        fail();
        return { ok: false, reason: 'vendor_error' };
      } finally {
        clearTimeout(timer);
        probing = false;
      }
    },
  };
}
