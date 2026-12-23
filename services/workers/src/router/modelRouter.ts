import { createCircuitBreaker, type CircuitBreaker } from './breaker.ts';
import type { VendorConfig, VendorRequest, VendorVerdict, VisionVendor } from './vendors.ts';

export type RouterVendor = { vendor: VisionVendor; config: VendorConfig };
export type RouterResult =
  | { kind: 'verdict'; vendorId: string; approved: boolean; confidence: number; reason?: string | undefined }
  | { kind: 'unavailable'; reason: string };

export type RouterOpts = { vendors: RouterVendor[]; confidenceThreshold: number; now: () => number };

async function callWithTimeout(vendor: VisionVendor, req: VendorRequest, timeoutMs: number): Promise<VendorVerdict> {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      vendor.judge(req, ac.signal),
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => { ac.abort(); rej(new Error('vendor_timeout')); }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Routes cheapest-first across vendors, each behind a timeout and circuit breaker. */
export function createModelRouter(opts: RouterOpts) {
  const ordered = [...opts.vendors]
    .sort((a, b) => a.vendor.costCents - b.vendor.costCents)
    .map((entry) => ({
      ...entry,
      breaker: createCircuitBreaker({ ...entry.config, now: opts.now }) as CircuitBreaker,
    }));

  return {
    breakers: new Map(ordered.map((e) => [e.vendor.id, e.breaker])),
    async route(req: VendorRequest): Promise<RouterResult> {
      let sawUnsure = false;
      for (const { vendor, config, breaker } of ordered) {
        const token = breaker.allow();
        if (token === null) continue;
        try {
          const v = await callWithTimeout(vendor, req, config.timeoutMs);
          breaker.onSuccess(token);
          if (v.confidence >= opts.confidenceThreshold) {
            return { kind: 'verdict', vendorId: vendor.id, approved: v.approved, confidence: v.confidence, reason: v.reason };
          }
          sawUnsure = true;
        } catch {
          breaker.onFailure(token);
        }
      }
      return { kind: 'unavailable', reason: sawUnsure ? 'low_confidence' : 'vendors_unavailable' };
    },
  };
}
