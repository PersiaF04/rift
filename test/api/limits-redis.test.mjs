import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeBoth } from '../../services/api/src/limits/bucket.ts';
import { createRedisClient } from '../../services/api/src/limits/redis.ts';

const cfg = (capacity, refillPerSec) => ({ capacity, refillPerSec });
const redisUrl = process.env.REDIS_URL;

test('real Redis: 50 concurrent calls, both denial directions, shared device, NOSCRIPT reload', async (t) => {
  if (!redisUrl) {
    if (process.env.CI) assert.fail('CI is set but REDIS_URL is missing');
    return t.skip('REDIS_URL not set locally; real-Redis Lua tests run in CI');
  }
  const client = createRedisClient(redisUrl);
  const pfx = `rl:test:${Date.now()}:${Math.random().toString(36).slice(2)}:`;
  const k = (s) => `${pfx}${s}`;
  const keys = ['player:race', 'dev:race', 'player:p1', 'player:p2', 'player:p3', 'dev:shared', 'dev:other', 'player:solo', 'dev:x1', 'dev:x2'].map(k);
  try {
    const now = 10_000;
    const race = Array.from({ length: 50 }, () =>
      consumeBoth(client, { playerKey: k('player:race'), deviceKey: k('dev:race'), player: cfg(10, 1), device: cfg(10, 1), cost: 1, nowMs: now }));
    assert.equal((await Promise.all(race)).filter((r) => r.allowed).length, 10);
    await client.cmd('SCRIPT', 'FLUSH');
    const p = cfg(5, 1), d = cfg(2, 0.5);
    assert.equal((await consumeBoth(client, { playerKey: k('player:p1'), deviceKey: k('dev:shared'), player: p, device: d, cost: 1, nowMs: now })).allowed, true);
    assert.equal((await consumeBoth(client, { playerKey: k('player:p2'), deviceKey: k('dev:shared'), player: p, device: d, cost: 1, nowMs: now })).allowed, true);
    const devDenied = await consumeBoth(client, { playerKey: k('player:p3'), deviceKey: k('dev:shared'), player: p, device: d, cost: 1, nowMs: now });
    assert.deepEqual(devDenied, { allowed: false, retryAfterSec: 2 });
    assert.equal((await consumeBoth(client, { playerKey: k('player:p3'), deviceKey: k('dev:other'), player: p, device: d, cost: 1, nowMs: now })).allowed, true);
    const pLow = cfg(1, 0.25), dHigh = cfg(5, 1);
    assert.equal((await consumeBoth(client, { playerKey: k('player:solo'), deviceKey: k('dev:x1'), player: pLow, device: dHigh, cost: 1, nowMs: now })).allowed, true);
    assert.deepEqual(await consumeBoth(client, { playerKey: k('player:solo'), deviceKey: k('dev:x2'), player: pLow, device: dHigh, cost: 1, nowMs: now }), { allowed: false, retryAfterSec: 4 });
  } finally {
    await client.cmd('DEL', ...keys).catch(() => {});
    await client.close();
  }
});
