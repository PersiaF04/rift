export interface RedisLike {
  evalsha(sha: string, keys: string[], args: (string | number)[]): Promise<[number, number]>;
  scriptLoad(script: string): Promise<string>;
}

export interface BucketConfig {
  capacity: number;
  refillPerSec: number;
}

export interface ConsumeBothInput {
  playerKey: string;
  deviceKey: string;
  player: BucketConfig;
  device: BucketConfig;
  cost: number;
  nowMs: number;
}

export type ConsumeResult = { allowed: true; retryAfterSec: 0 } | { allowed: false; retryAfterSec: number };

/** Atomic two-key token bucket. Consumes both keys only if both allow; needs single-primary Redis (cross-slot keys). */
export const CONSUME_BOTH_LUA = `
local function state(key, cap, refill, now)
  local r = redis.call('HMGET', key, 't', 'ts')
  local t, ts = tonumber(r[1]), tonumber(r[2])
  if not t or not ts then return cap end
  return math.min(cap, t + math.max(0, (now - ts) / 1000) * refill)
end
local pCap, pRef, dCap, dRef = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4])
local cost, now = tonumber(ARGV[5]), tonumber(ARGV[6])
local pt, dt = state(KEYS[1], pCap, pRef, now), state(KEYS[2], dCap, dRef, now)
if pt >= cost and dt >= cost then
  redis.call('HSET', KEYS[1], 't', tostring(pt - cost), 'ts', tostring(now))
  redis.call('EXPIRE', KEYS[1], math.max(60, math.ceil(pCap / pRef) * 2))
  redis.call('HSET', KEYS[2], 't', tostring(dt - cost), 'ts', tostring(now))
  redis.call('EXPIRE', KEYS[2], math.max(60, math.ceil(dCap / dRef) * 2))
  return {1, 0}
end
local pw = pt < cost and (cost - pt) / pRef or 0
local dw = dt < cost and (cost - dt) / dRef or 0
return {0, math.max(1, math.ceil(math.max(pw, dw)))}
`.trim();

const shas = new WeakMap<RedisLike, string>();

export async function consumeBoth(redis: RedisLike, input: ConsumeBothInput): Promise<ConsumeResult> {
  const keys = [input.playerKey, input.deviceKey];
  const args = [input.player.capacity, input.player.refillPerSec, input.device.capacity, input.device.refillPerSec, input.cost, input.nowMs];
  let sha = shas.get(redis) ?? (await redis.scriptLoad(CONSUME_BOTH_LUA));
  shas.set(redis, sha);
  let raw: [number, number];
  try {
    raw = await redis.evalsha(sha, keys, args);
  } catch (err) {
    if (!(err instanceof Error) || !err.message.includes('NOSCRIPT')) throw err;
    sha = await redis.scriptLoad(CONSUME_BOTH_LUA);
    shas.set(redis, sha);
    raw = await redis.evalsha(sha, keys, args);
  }
  return raw[0] === 1 ? { allowed: true, retryAfterSec: 0 } : { allowed: false, retryAfterSec: Math.max(1, Math.ceil(raw[1])) };
}

type ScriptArgs = [pCap: number, pRef: number, dCap: number, dRef: number, cost: number, now: number];
/** The six numeric ARGV of CONSUME_BOTH_LUA; the script fails on any other count, and so does the fake. */
function scriptArgs(args: readonly (string | number)[]): ScriptArgs {
  if (args.length !== 6) throw new Error('ERR the script needs six arguments');
  return args.map(Number) as ScriptArgs;
}

/** In-memory fake with CONSUME_BOTH_LUA semantics for unit tests. */
export function createMemoryBucketRedis(): RedisLike & { flushScripts(): void } {
  const buckets = new Map<string, { t: number; ts: number }>();
  let loaded: string | null = null;
  const tokens = (key: string, cap: number, refill: number, now: number) => {
    const b = buckets.get(key);
    return b ? Math.min(cap, b.t + Math.max(0, (now - b.ts) / 1000) * refill) : cap;
  };
  return {
    flushScripts() { loaded = null; },
    async scriptLoad(script) { loaded = `fake:${script.length}`; return loaded; },
    async evalsha(sha, [pk, dk], args) {
      if (sha !== loaded) throw new Error('NOSCRIPT No matching script');
      if (pk === undefined || dk === undefined) throw new Error('ERR the script needs two keys');
      const [pCap, pRef, dCap, dRef, cost, now] = scriptArgs(args);
      const pt = tokens(pk, pCap, pRef, now);
      const dt = tokens(dk, dCap, dRef, now);
      if (pt >= cost && dt >= cost) {
        buckets.set(pk, { t: pt - cost, ts: now });
        buckets.set(dk, { t: dt - cost, ts: now });
        return [1, 0];
      }
      const pw = pt < cost ? (cost - pt) / pRef : 0;
      const dw = dt < cost ? (cost - dt) / dRef : 0;
      return [0, Math.max(1, Math.ceil(Math.max(pw, dw)))];
    },
  };
}
