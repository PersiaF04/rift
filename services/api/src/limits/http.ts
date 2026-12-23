import type { ServerResponse } from 'node:http';
import type { ApiError } from '@rift/contracts';
import { checkAiRoute } from './policy.ts';
import type { PolicyDeps, RouteRequest } from './policy.ts';

/** The shared 429 wire shape from @rift/contracts; mobile maps `code` to its `kind`. */
export type RateLimitedBody = Extract<ApiError, { code: 'rate_limited' }>;

export interface RateLimitResponse {
  status: 429;
  headers: { 'retry-after': string; 'content-type': 'application/json' };
  body: RateLimitedBody;
}

export type RateLimitGuard = (req: RouteRequest) => Promise<RateLimitResponse | undefined>;

/** The single source of the 429 response; Retry-After is a whole number of seconds, at least 1. */
export function rateLimitedResponse(retryAfterSec: number): RateLimitResponse {
  const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSec));
  return {
    status: 429,
    headers: { 'retry-after': String(retryAfterSeconds), 'content-type': 'application/json' },
    body: { code: 'rate_limited', message: 'Too many requests', retryAfterSeconds },
  };
}

export function rateLimitGuard(deps: PolicyDeps): RateLimitGuard {
  return async (req) => {
    const r = await checkAiRoute(deps, req);
    return r.allowed ? undefined : rateLimitedResponse(r.retryAfterSec);
  };
}

export function writeRateLimit(res: ServerResponse, denied: RateLimitResponse): void {
  res.writeHead(denied.status, denied.headers);
  res.end(JSON.stringify(denied.body));
}
