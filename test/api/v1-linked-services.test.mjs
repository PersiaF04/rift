import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { disconnectedService, LINKED_SERVICES, linkedServiceRoutes, listLinkedServices } from '../../services/api/src/linked/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('linked-secret-linked-secret-linked-00', () => 0);
const PATH = '/v1/services';
const auth = (player, key) => ({ authorization: `Bearer ${sessions.issue(player)}`, ...(key ? { 'idempotency-key': key } : {}) });
const UNLINK = (id) => `/v1/services/${id}/connect`;
const NONE = [{ id: 'github', name: 'GitHub', status: 'disconnected' }, { id: 'reading', name: 'Reading import', status: 'disconnected' }];

test('the catalogue uses the app’s service ids, in the screen’s order', () => {
  assert.deepEqual(LINKED_SERVICES.map((s) => s.id), ['github', 'reading']);
});

test('a player with no rows sees every service disconnected', () => {
  assert.deepEqual(listLinkedServices([]), NONE);
});

test('a row sets its service’s status, handle and note; the others stay disconnected', () => {
  const rows = [
    { serviceId: 'reading', status: 'auth_failed', handle: null, note: 'The shelf file could not be read.' },
    { serviceId: 'github', status: 'connected', handle: '@player', note: null },
  ];
  assert.deepEqual(listLinkedServices(rows), [
    { id: 'github', name: 'GitHub', status: 'connected', handle: '@player' },
    { id: 'reading', name: 'Reading import', status: 'auth_failed', note: 'The shelf file could not be read.' },
  ]);
  assert.deepEqual(listLinkedServices([{ serviceId: 'github', status: 'revoked', handle: null, note: null }])[1], NONE[1]);
});

test('a row for a service RIFT no longer offers is dropped', () => {
  assert.deepEqual(listLinkedServices([{ serviceId: 'strava', status: 'connected', handle: 'x', note: null }]), NONE);
});

test('GET lists the caller’s own services and needs a bearer token', () => {
  const asked = [];
  const store = { async list(p) { asked.push(p); return NONE; } };
  return withV1(linkedServiceRoutes({ store, sessions }), async (call) => {
    assert.deepEqual(await call(PATH, { method: 'GET', headers: auth('p1') }), { status: 200, body: NONE });
    assert.equal((await call(PATH, { method: 'GET' })).status, 401);
    assert.deepEqual(asked, ['p1']);
  });
});

test('an offered service unlinks to its disconnected entry; an unknown id has none', () => {
  assert.deepEqual(disconnectedService('github'), NONE[0]);
  assert.deepEqual(disconnectedService('reading'), NONE[1]);
  assert.equal(disconnectedService('strava'), undefined);
  assert.equal(disconnectedService(''), undefined);
});

test('DELETE unlinks the caller’s own service once per key and answers it disconnected', () => {
  const removed = [];
  const store = { async list() { return NONE; }, async disconnect(p, id) { removed.push([p, id]); } };
  return withV1(linkedServiceRoutes({ store, sessions }), async (call) => {
    const del = (id, key, player = 'p1') => call(UNLINK(id), { method: 'DELETE', headers: auth(player, key) });
    assert.deepEqual(await del('github', 'unlink-key-1'), { status: 200, body: NONE[0] });
    assert.deepEqual(await del('github', 'unlink-key-1'), { status: 200, body: NONE[0] });
    assert.deepEqual(removed, [['p1', 'github']]);
    assert.deepEqual(await del('reading', 'unlink-key-2', 'p2'), { status: 200, body: NONE[1] });
    assert.deepEqual(removed.at(-1), ['p2', 'reading']);
  });
});

test('DELETE refuses an unknown service, a missing key and a missing token, and removes nothing', () => {
  const removed = [];
  const store = { async list() { return NONE; }, async disconnect(p, id) { removed.push([p, id]); } };
  return withV1(linkedServiceRoutes({ store, sessions }), async (call) => {
    assert.equal((await call(UNLINK('strava'), { method: 'DELETE', headers: auth('p1', 'unlink-key-3') })).status, 404);
    assert.equal((await call(UNLINK('github'), { method: 'DELETE', headers: auth('p1') })).status, 400);
    assert.equal((await call(UNLINK('github'), { method: 'DELETE', headers: { 'idempotency-key': 'unlink-key-4' } })).status, 401);
    assert.deepEqual(removed, []);
  });
});

test('postgres: createV1 mounts the list, which reads only the caller’s rows', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'linked-wiring-secret-linked-wiring-0' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const anon = (key) => fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': key } }).then((r) => r.json());
  const [me, other] = [await anon('linked-anon-1'), await anon('linked-anon-2')];
  const get = (token) => fetch(url(PATH), { headers: { authorization: `Bearer ${token}` } }).then((r) => r.json());
  assert.deepEqual(await get(me.token), NONE);
  await db.query(`INSERT INTO linked_services (player_id, service_id, status, handle, updated_at) VALUES ($1, 'github', 'connected', '@me', now())`, [me.playerId]);
  assert.deepEqual(await get(me.token), [{ ...NONE[0], status: 'connected', handle: '@me' }, NONE[1]]);
  assert.deepEqual(await get(other.token), NONE);
  await assert.rejects(db.query(`INSERT INTO linked_services (player_id, service_id, status, updated_at) VALUES ($1, 'github', 'disconnected', now())`, [other.playerId]));
});

test('postgres: DELETE removes only the caller’s row for that service, and unlinking again still answers disconnected', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'linked-wiring-secret-linked-wiring-0' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const anon = (key) => fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': key } }).then((r) => r.json());
  const [me, other] = [await anon('unlink-anon-1'), await anon('unlink-anon-2')];
  const link = (p, id) => db.query(`INSERT INTO linked_services (player_id, service_id, status, handle, updated_at) VALUES ($1, $2, 'connected', '@h', now())`, [p, id]);
  await link(me.playerId, 'github'); await link(me.playerId, 'reading'); await link(other.playerId, 'github');
  const del = (token, key) => fetch(url(UNLINK('github')), { method: 'DELETE', headers: { authorization: `Bearer ${token}`, 'idempotency-key': key } })
    .then(async (r) => ({ status: r.status, body: await r.json() }));
  assert.deepEqual(await del(me.token, 'unlink-pg-1'), { status: 200, body: NONE[0] });
  const left = await db.query('SELECT player_id, service_id FROM linked_services ORDER BY player_id = $1 DESC, service_id', [me.playerId]);
  assert.deepEqual(left.rows, [{ player_id: me.playerId, service_id: 'reading' }, { player_id: other.playerId, service_id: 'github' }]);
  assert.deepEqual(await del(me.token, 'unlink-pg-2'), { status: 200, body: NONE[0] });
});
