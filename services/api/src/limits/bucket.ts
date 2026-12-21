import { createHash } from 'node:crypto';

export interface RedisLike {
  evalsha(sha: string, keys: string[], args: (string | number)[]): Promise<unknown>;
  scriptLoad(script: string): Promise<string>;
}

export interface BucketConfig {
  capacity: number;
  refillPerSec: number;
}

export interface ConsumeBothRequest {
  playerKey: string;
  deviceKey: string;
  player: BucketConfig;
  device: BucketConfig;
  cost: number;
  nowMs: number;
}

export interface ConsumeBothResult {
  allowed: boolean;
  retryAfterSec: number;
}

// Atomic dual-bucket script. Uses cross-slot player and device keys, so it requires single-primary Redis.
export const CONSUME_BOTH_LUA = `
local function read(k, cap, rate, now)
  local v = redis.call('HMGET', k, 't', 'ts')
  local t = tonumber(v[1]) or cap
  local ts = tonumber(v[2]) or now
  local dt = math.max(0, now - ts) / 1000.0
  return math.min(cap, math.max(0, t + dt * rate))
end
local pCap, pRate = tonumber(ARGV[1]), tonumber(ARGV[2])
local dCap, dRate = tonumber(ARGV[3]), tonumber(ARGV[4])
local cost, now = tonumber(ARGV[5]), tonumber(ARGV[6])
local pTok = read(KEYS[1], pCap, pRate, now)
local dTok = read(KEYS[2], dCap, dRate, now)
if pTok >= cost and dTok >= cost then
  redis.call('HSET', KEYS[1], 't', pTok - cost, 'ts', now)
  redis.call('PEXPIRE', KEYS[1], math.max(1000, math.ceil((pCap / pRate) * 2000)))
  redis.call('HSET', KEYS[2], 't', dTok - cost, 'ts', now)
  redis.call('PEXPIRE', KEYS[2], math.max(1000, math.ceil((dCap / dRate) * 2000)))
  return {1, 0}
end
local pw = pTok < cost and math.max(1, math.ceil((cost - pTok) / pRate)) or 0
local dw = dTok < cost and math.max(1, math.ceil((cost - dTok) / dRate)) or 0
return {0, math.max(pw, dw)}
`.trim();

const SCRIPT_SHA = createHash('sha1').update(CONSUME_BOTH_LUA).digest('hex');

export async function consumeBoth(redis: RedisLike, req: ConsumeBothRequest): Promise<ConsumeBothResult> {
  const keys = [req.playerKey, req.deviceKey];
  const args = [req.player.capacity, req.player.refillPerSec, req.device.capacity, req.device.refillPerSec, req.cost, req.nowMs];
  let raw: unknown;
  try {
    raw = await redis.evalsha(SCRIPT_SHA, keys, args);
  } catch (err) {
    if (!(err instanceof Error) || !err.message.includes('NOSCRIPT')) throw err;
    const sha = await redis.scriptLoad(CONSUME_BOTH_LUA);
    raw = await redis.evalsha(sha, keys, args);
  }
  const [ok, wait] = raw as [number | string, number | string];
  return { allowed: Number(ok) === 1, retryAfterSec: Number(wait) };
}
