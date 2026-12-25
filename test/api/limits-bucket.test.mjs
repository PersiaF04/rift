import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeBoth, createMemoryBucketRedis } from '../../services/api/src/limits/bucket.ts';

const cfg = (capacity, refillPerSec) => ({ capacity, refillPerSec });

test('burst, refill, retryAfterSec rounded up min 1, and no negative tokens', async () => {
  const redis = createMemoryBucketRedis();
  const base = { playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', player: cfg(3, 1), device: cfg(3, 1), cost: 1 };
  assert.deepEqual(await consumeBoth(redis, { ...base, nowMs: 1000 }), { allowed: true, retryAfterSec: 0 });
  assert.deepEqual(await consumeBoth(redis, { ...base, nowMs: 1000 }), { allowed: true, retryAfterSec: 0 });
  assert.deepEqual(await consumeBoth(redis, { ...base, nowMs: 1000 }), { allowed: true, retryAfterSec: 0 });
  assert.deepEqual(await consumeBoth(redis, { ...base, nowMs: 1000 }), { allowed: false, retryAfterSec: 1 });
  assert.deepEqual(await consumeBoth(redis, { ...base, nowMs: 1500 }), { allowed: false, retryAfterSec: 1 });
  assert.deepEqual(await consumeBoth(redis, { ...base, nowMs: 2000 }), { allowed: true, retryAfterSec: 0 });
});

test('denial leaves the other bucket untouched and returns the worse wait', async () => {
  const redis = createMemoryBucketRedis();
  const p = cfg(2, 0.5), d = cfg(1, 0.25);
  assert.equal((await consumeBoth(redis, { playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', player: p, device: d, cost: 1, nowMs: 0 })).allowed, true);
  assert.deepEqual(await consumeBoth(redis, { playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', player: p, device: d, cost: 1, nowMs: 0 }), { allowed: false, retryAfterSec: 4 });
  assert.equal((await consumeBoth(redis, { playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d2', player: p, device: d, cost: 1, nowMs: 0 })).allowed, true);
  assert.deepEqual(await consumeBoth(redis, { playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', player: p, device: d, cost: 1, nowMs: 0 }), { allowed: false, retryAfterSec: 4 });
});

test('one device across 3 players, one player across 3 devices, and NOSCRIPT reload', async () => {
  const redis = createMemoryBucketRedis();
  const p = cfg(5, 1), d = cfg(2, 1);
  assert.equal((await consumeBoth(redis, { playerKey: 'rl:player:a', deviceKey: 'rl:dev:shared', player: p, device: d, cost: 1, nowMs: 0 })).allowed, true);
  assert.equal((await consumeBoth(redis, { playerKey: 'rl:player:b', deviceKey: 'rl:dev:shared', player: p, device: d, cost: 1, nowMs: 0 })).allowed, true);
  assert.equal((await consumeBoth(redis, { playerKey: 'rl:player:c', deviceKey: 'rl:dev:shared', player: p, device: d, cost: 1, nowMs: 0 })).allowed, false);
  redis.flushScripts();
  const p2 = cfg(2, 1), d2 = cfg(5, 1);
  assert.equal((await consumeBoth(redis, { playerKey: 'rl:player:solo', deviceKey: 'rl:dev:x1', player: p2, device: d2, cost: 1, nowMs: 0 })).allowed, true);
  assert.equal((await consumeBoth(redis, { playerKey: 'rl:player:solo', deviceKey: 'rl:dev:x2', player: p2, device: d2, cost: 1, nowMs: 0 })).allowed, true);
  assert.equal((await consumeBoth(redis, { playerKey: 'rl:player:solo', deviceKey: 'rl:dev:x3', player: p2, device: d2, cost: 1, nowMs: 0 })).allowed, false);
});

test('the fake fails like the script when keys or arguments are missing', async () => {
  const redis = createMemoryBucketRedis();
  const sha = await redis.scriptLoad('x');
  await assert.rejects(redis.evalsha(sha, ['p'], [1, 1, 1, 1, 1, 0]), /two keys/);
  await assert.rejects(redis.evalsha(sha, ['p', 'd'], [1, 1, 1, 1, 1]), /six arguments/);
  assert.deepEqual(await redis.evalsha(sha, ['p', 'd'], [1, 1, 1, 1, 1, 0]), [1, 0]);
});
