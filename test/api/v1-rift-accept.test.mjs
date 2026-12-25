import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { acceptRoutes, createPgRiftStarts } from '../../services/api/src/modules/quests-rota/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createRouter } from '../../services/api/src/http/router.ts';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import { dbIdempotency, inIdempotentTx } from '../../services/api/src/idempotency.ts';
import { withV1 } from './support/v1.mjs';
import { DB_URL, freshDb, skip } from './helper.mjs';

const DAY = 86_400_000;
const sessions = createSessionSigner('accept-secret-accept-secret-accept-0', () => 0);
const memoryStarts = () => {
  const seen = new Map();
  return { calls: [], async start(p, r, at) { this.calls.push([p, r]); const k = `${p}|${r}|${Math.floor(at / DAY)}`; if (!seen.has(k)) seen.set(k, at); return { startedAt: seen.get(k) }; } };
};
const setup = () => {
  const starts = memoryStarts();
  const routes = acceptRoutes({ onBoard: async (p, r) => (p === 'p1' || p === 'p2') && r.startsWith('rift '), starts, sessions, now: () => 5_000 });
  return { starts, routes };
};
const post = (call, rift, { player = 'p1', key = 'accept-key-1' } = {}) => call(`/v1/rifts/${encodeURIComponent(rift)}/accept`, {
  headers: { ...(player && { authorization: `Bearer ${sessions.issue(player)}` }), ...(key && { 'idempotency-key': key }) },
});

test('accept opens a Rift on the caller\'s board and replays the same reply for a retried key', () => {
  const { starts, routes } = setup();
  return withV1(routes, async (call) => {
    const r = await post(call, 'rift a');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { riftId: 'rift a', startedAt: new Date(5_000).toISOString() });
    assert.deepEqual((await post(call, 'rift a')).body, r.body);
    assert.deepEqual(starts.calls, [['p1', 'rift a']]);
  });
});

test('a Rift off the board is 404; no token is 401; a missing Idempotency-Key is refused; nothing starts', () => {
  const { starts, routes } = setup();
  return withV1(routes, async (call) => {
    assert.deepEqual([(await post(call, 'gone')).status, (await post(call, 'gone', { key: 'k-other-1' })).body.error.code], [404, 'rift_not_on_board']);
    assert.equal((await post(call, 'nope', { player: 'p3', key: 'k-other-2' })).status, 404);
    assert.equal((await post(call, 'rift a', { player: null, key: 'k-other-3' })).status, 401);
    assert.equal((await post(call, 'rift a', { key: null })).status, 400);
    assert.deepEqual(starts.calls, []);
  });
});

test('Postgres starts: concurrent and repeat accepts keep the first start; the next UTC day starts again', { skip }, async () => {
  const { db, done } = await freshDb();
  try {
    await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
    const starts = createPgRiftStarts(db);
    const runs = await Promise.all([DAY + 10, DAY + 20, DAY + 30].map((at) => starts.start('p1', 'r1', at)));
    assert.equal(new Set(runs.map((r) => r.startedAt)).size, 1);
    assert.deepEqual(await starts.start('p1', 'r1', 2 * DAY - 1), runs[0]);
    assert.deepEqual(await starts.start('p1', 'r1', 2 * DAY + 5), { startedAt: 2 * DAY + 5 });
    assert.equal((await db.query('SELECT count(*)::int AS n FROM rift_starts')).rows[0].n, 2);
  } finally {
    await done();
  }
});

test('a replay needs the caller\'s token and is bound to that player and Rift', () => {
  const { starts, routes } = setup();
  return withV1(routes, async (call) => {
    await post(call, 'rift a');
    assert.equal((await post(call, 'rift a', { player: null })).status, 401);
    assert.equal((await post(call, 'rift a', { player: 'p2' })).status, 200);
    assert.equal((await post(call, 'rift b')).body.riftId, 'rift b');
    assert.deepEqual(starts.calls, [['p1', 'rift a'], ['p2', 'rift a'], ['p1', 'rift b']]);
  });
});

test('Postgres: on a one-connection pool an accept commits with its key on the same connection', { skip, timeout: 15_000 }, async () => {
  const { schema, done } = await freshDb();
  const db = createPgDb(DB_URL, { schema, max: 1 });
  try {
    await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
    const pgRoutes = acceptRoutes({ onBoard: async () => true, starts: createPgRiftStarts(inIdempotentTx(db)), sessions, now: () => DAY });
    const server = createServer({ db, clock: () => new Date(0), v1: createRouter(pgRoutes, { idempotency: dbIdempotency(db) }) });
    await new Promise((r) => server.listen(0, r));
    const accept = () => fetch(`http://127.0.0.1:${server.address().port}/v1/rifts/r1/accept`, { method: 'POST', headers: { authorization: `Bearer ${sessions.issue('p1')}`, 'idempotency-key': 'pg-accept-1' }, signal: AbortSignal.timeout(5_000) }).then((r) => r.json());
    try {
      const [a, b] = await Promise.all([accept(), accept()]);
      assert.deepEqual([a, b], [{ riftId: 'r1', startedAt: new Date(DAY).toISOString() }, a]);
    } finally { await new Promise((r) => server.close(r)); }
  } finally {
    await db.close();
    await done();
  }
});
