import { consumeBoth } from './bucket.ts';
import type { BucketConfig, ConsumeResult, RedisLike } from './bucket.ts';

export type AiCostClass = 'judge' | 'keeper' | 'media';

export interface AiRouteRule {
  cls: AiCostClass;
  cost: number;
  sheddable: boolean;
  perPlayer: BucketConfig;
  perDevice: BucketConfig;
}

// TUNABLE placeholders (unmeasured defaults; override via env in production).
export const DEFAULT_PLAYER_BUCKET: BucketConfig = { capacity: 10, refillPerSec: 0.25 };
export const DEFAULT_DEVICE_BUCKET: BucketConfig = { capacity: 15, refillPerSec: 0.5 };

export const AI_ROUTES: Readonly<Record<string, AiRouteRule>> = {
  'POST /proofs': { cls: 'judge', cost: 1, sheddable: false, perPlayer: DEFAULT_PLAYER_BUCKET, perDevice: DEFAULT_DEVICE_BUCKET },
  'POST /keeper/session': { cls: 'keeper', cost: 2, sheddable: false, perPlayer: DEFAULT_PLAYER_BUCKET, perDevice: DEFAULT_DEVICE_BUCKET },
  'POST /media/jobs': { cls: 'media', cost: 1, sheddable: true, perPlayer: DEFAULT_PLAYER_BUCKET, perDevice: DEFAULT_DEVICE_BUCKET },
};

export interface RouteRequest {
  route: string;
  playerId: string;
  attestedDeviceId?: string;
  installId: string;
}

export interface PolicyDeps {
  redis: RedisLike;
  now: () => number;
  routes?: Readonly<Record<string, AiRouteRule>>;
  log?: (level: 'warn', msg: string, fields?: Record<string, unknown>) => void;
}

export function deviceIdOf(req: Pick<RouteRequest, 'attestedDeviceId' | 'installId'>): string {
  return req.attestedDeviceId || req.installId;
}

export async function checkAiRoute(deps: PolicyDeps, req: RouteRequest): Promise<ConsumeResult> {
  const rule = (deps.routes ?? AI_ROUTES)[req.route];
  if (!rule) return { allowed: true, retryAfterSec: 0 };
  try {
    return await consumeBoth(deps.redis, {
      playerKey: `rl:player:${req.playerId}`,
      deviceKey: `rl:dev:${deviceIdOf(req)}`,
      player: rule.perPlayer,
      device: rule.perDevice,
      cost: rule.cost,
      nowMs: deps.now(),
    });
  } catch (err) {
    deps.log?.('warn', 'rate limit redis error; failing open', { route: req.route, err: err instanceof Error ? err.message : String(err) });
    return { allowed: true, retryAfterSec: 0 };
  }
}
