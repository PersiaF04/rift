import type { ServerResponse } from 'node:http';
import { checkAiRoute } from './policy.ts';
import type { PolicyDeps, RouteRequest } from './policy.ts';

/** Matches mobile ApiError (`apps/mobile/src/api/types.ts:65`). Canonicalized in @rift/contracts once merged. */
export interface RateLimitedBody {
  kind: 'rate_limited';
  retryAfterSeconds: number;
}

export interface RateLimitResponse {
  status: 429;
  headers: { 'retry-after': string; 'content-type': 'application/json' };
  body: RateLimitedBody;
}

export function rateLimitGuard(deps: PolicyDeps): (req: RouteRequest) => Promise<RateLimitResponse | undefined> {
  return async (req) => {
    const r = await checkAiRoute(deps, req);
    if (r.allowed) return undefined;
    const retryAfterSeconds = Math.max(1, Math.ceil(r.retryAfterSec));
    return {
      status: 429,
      headers: { 'retry-after': String(retryAfterSeconds), 'content-type': 'application/json' },
      body: { kind: 'rate_limited', retryAfterSeconds },
    };
  };
}

export function writeRateLimit(res: ServerResponse, denied: RateLimitResponse): void {
  res.writeHead(denied.status, denied.headers);
  res.end(JSON.stringify(denied.body));
}
