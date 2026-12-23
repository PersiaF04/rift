import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { ApiErrorSchema } from '@rift/contracts';
import { parseContractError } from '../../apps/mobile/src/api/contracts.ts';
import { AI_ROUTES, createMemoryBucketRedis, deviceIdOf, rateLimitGuard, writeRateLimit } from '../../services/api/src/limits/index.ts';

test('non-AI routes pass untouched and attestedDeviceId is preferred over installId', async () => {
  assert.equal(deviceIdOf({ attestedDeviceId: 'att-1', installId: 'inst-1' }), 'att-1');
  assert.equal(deviceIdOf({ installId: 'inst-1' }), 'inst-1');
  const guard = rateLimitGuard({ redis: createMemoryBucketRedis(), now: () => 0 });
  assert.equal(await guard({ route: 'GET /healthz', playerId: 'p1', installId: 'd1' }), undefined);
});

test('AI route denial returns 429, integer Retry-After >= 1, and contracts-shaped body that mobile maps over HTTP', async () => {
  const routes = { 'POST /proofs': { ...AI_ROUTES['POST /proofs'], perPlayer: { capacity: 1, refillPerSec: 0.5 }, perDevice: { capacity: 5, refillPerSec: 1 } } };
  const guard = rateLimitGuard({ redis: createMemoryBucketRedis(), now: () => 0, routes });
  const server = createServer(async (req, res) => {
    const denied = await guard({ route: `${req.method} ${req.url}`, playerId: 'p1', attestedDeviceId: 'att-1', installId: 'inst-1' });
    if (denied) return writeRateLimit(res, denied);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise((r) => server.listen(0, r));
  try {
    const url = `http://127.0.0.1:${server.address().port}/proofs`;
    assert.equal((await fetch(url, { method: 'POST' })).status, 200);
    const r2 = await fetch(url, { method: 'POST' });
    assert.equal(r2.status, 429);
    assert.equal(r2.headers.get('retry-after'), '2');
    const body = await r2.json();
    assert.equal(ApiErrorSchema.safeParse(body).success, true);
    assert.deepEqual(body, { code: 'rate_limited', message: 'Too many requests', retryAfterSeconds: 2 });
    assert.deepEqual(parseContractError(body), { kind: 'rate_limited', retryAfterSeconds: 2 });
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('Redis error fails open and logs a warning', async () => {
  const logs = [];
  const broken = { evalsha: async () => { throw new Error('ECONNREFUSED'); }, scriptLoad: async () => { throw new Error('ECONNREFUSED'); } };
  const guard = rateLimitGuard({ redis: broken, now: () => 0, log: (lvl, msg, f) => logs.push({ lvl, msg, f }) });
  assert.equal(await guard({ route: 'POST /proofs', playerId: 'p1', installId: 'd1' }), undefined);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].lvl, 'warn');
});
