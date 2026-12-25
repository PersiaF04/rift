import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../../services/api/src/server.ts';
import { createRouter } from '../../services/api/src/http/router.ts';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { consumeNonce, createMemoryNonceStore, nonceRoutes } from '../../services/api/src/modules/proof/index.ts';
import { createPgRiftStarts } from '../../services/api/src/modules/quests-rota/index.ts';
import { memoryIdempotency } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('nonce-secret-nonce-secret-nonce-000', () => 0);
const nonces = { store: createMemoryNonceStore(), now: () => 10_000, maxActive: 2, ttlMs: 60_000 };
const routes = nonceRoutes({ opened: async (p, r) => p === 'p1' && r === 'rift-a', nonces, sessions });

async function serve(fn) {
  const server = createServer({ db: { query: async () => ({ rows: [] }) }, clock: () => new Date(0), v1: createRouter(routes, { idempotency: memoryIdempotency() }) });
  await new Promise((r) => server.listen(0, r));
  const post = async (rift, player = 'p1') => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/v1/rifts/${rift}/nonce`, { method: 'POST', headers: player ? { authorization: `Bearer ${sessions.issue(player)}` } : {} });
    return { status: res.status, retryAfter: res.headers.get('retry-after'), body: await res.json() };
  };
  try { await fn(post); } finally { await new Promise((r) => server.close(r)); }
}

test('an opened Rift gets a single-use nonce bound to the player and Rift; the cap answers 429 with Retry-After', () => serve(async (post) => {
  const a = await post('rift-a');
  assert.equal(a.status, 200);
  assert.deepEqual([typeof a.body.value, a.body.expiresAt], ['string', new Date(70_000).toISOString()]);
  assert.equal(await consumeNonce(nonces, 'p1', 'rift-b', a.body.value), false);
  assert.equal(await consumeNonce(nonces, 'p1', 'rift-a', a.body.value), true);
  assert.equal(await consumeNonce(nonces, 'p1', 'rift-a', a.body.value), false);
  assert.equal((await post('rift-a')).status, 200);
  assert.equal((await post('rift-a')).status, 200);
  const capped = await post('rift-a');
  assert.deepEqual([capped.status, capped.body.error.code, capped.retryAfter], [429, 'nonce_limit', '60']);
}));

test('a Rift the player has not opened is 409 and no token is 401', () => serve(async (post) => {
  assert.deepEqual([(await post('rift-z')).status, (await post('rift-z')).body.error.code], [409, 'rift_not_open']);
  assert.equal((await post('rift-a', 'p2')).status, 409);
  assert.equal((await post('rift-a', null)).status, 401);
}));

test('Postgres: a Rift counts as opened only on the UTC day it was accepted', { skip }, async () => {
  const { db, done } = await freshDb();
  try {
    const DAY = 86_400_000;
    await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
    const starts = createPgRiftStarts(db);
    assert.equal(await starts.opened('p1', 'r1', DAY + 5), false);
    await starts.start('p1', 'r1', DAY + 5);
    assert.deepEqual(await Promise.all([starts.opened('p1', 'r1', 2 * DAY - 1), starts.opened('p1', 'r1', 2 * DAY), starts.opened('p1', 'r2', DAY + 6)]), [true, false, false]);
  } finally {
    await done();
  }
});
