import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import { createRouter } from '../../services/api/src/http/router.ts';
import { dbIdempotency, inIdempotentTx } from '../../services/api/src/idempotency.ts';
import { createPgNotificationSettings, DEFAULT_NOTIFICATION_SETTINGS, NOTIFICATION_KINDS, notificationSettingsRoutes } from '../../services/api/src/notifications/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { DB_URL, freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('notify-secret-notify-secret-notify-00', () => 0);
const AT = Date.UTC(2026, 11, 26, 9);
const QUIET = {
  quietHours: { enabled: false, startHour: 21, endHour: 6 },
  kinds: Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, k !== 'duel_result'])),
  weeklyCap: 3,
  smartSend: false,
};
const memoryStore = () => {
  const rows = new Map();
  return { puts: 0, async get(p) { return rows.get(p); }, async put(p, input) { this.puts++; rows.set(p, input); return input; } };
};
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });
const PATH = '/v1/notifications/settings';

test('GET serves the app defaults until a PUT; PUT stores, replays its key and is per player', () => {
  const store = memoryStore();
  return withV1(notificationSettingsRoutes({ store, sessions, now: () => AT }), async (call) => {
    const get = (player) => call(PATH, { method: 'GET', headers: auth(player) });
    const put = (player, body, key) => call(PATH, { method: 'PUT', body: JSON.stringify(body), headers: { ...auth(player), 'idempotency-key': key } });
    assert.deepEqual(await get('p1'), { status: 200, body: DEFAULT_NOTIFICATION_SETTINGS });
    assert.deepEqual(await put('p1', QUIET, 'notify-key-1'), { status: 200, body: QUIET });
    assert.deepEqual(await put('p1', { ...QUIET, weeklyCap: 9 }, 'notify-key-1'), { status: 200, body: QUIET }, 'the same key replays');
    assert.equal(store.puts, 1);
    assert.deepEqual((await get('p1')).body, QUIET);
    assert.deepEqual((await get('p2')).body, DEFAULT_NOTIFICATION_SETTINGS);
  });
});

test('notification settings need a bearer token; a bad body is a 422 and stores nothing', () => {
  const store = memoryStore();
  return withV1(notificationSettingsRoutes({ store, sessions, now: () => AT }), async (call) => {
    assert.equal((await call(PATH, { method: 'GET' })).status, 401);
    assert.equal((await call(PATH, { method: 'PUT', body: JSON.stringify(QUIET), headers: { 'idempotency-key': 'notify-key-2' } })).status, 401);
    const bad = await call(PATH, { method: 'PUT', body: JSON.stringify({ ...QUIET, weeklyCap: 99 }), headers: { ...auth('p1'), 'idempotency-key': 'notify-key-3' } });
    assert.deepEqual([bad.status, bad.body.error.code], [422, 'invalid_notification_settings']);
    assert.equal(store.puts, 0);
  });
});

test('postgres: createV1 mounts notification settings for a signed-in player', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'notify-wiring-secret-notify-wiring-00' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { token } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'notify-anon-1' } }).then((r) => r.json());
  const headers = { authorization: `Bearer ${token}`, 'idempotency-key': 'notify-put-1', 'content-type': 'application/json' };
  assert.deepEqual(await fetch(url(PATH), { headers: { authorization: headers.authorization } }).then((r) => r.json()), DEFAULT_NOTIFICATION_SETTINGS);
  const put = await fetch(url(PATH), { method: 'PUT', headers, body: JSON.stringify(QUIET) }).then((r) => r.json());
  assert.deepEqual(put, QUIET);
  assert.deepEqual(await fetch(url(PATH), { headers: { authorization: headers.authorization } }).then((r) => r.json()), QUIET);
});

test('postgres: on a one-connection pool a save commits with its key on the same connection', { skip, timeout: 15_000 }, async () => {
  const { schema, done } = await freshDb();
  const db = createPgDb(DB_URL, { schema, max: 1 });
  try {
    await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
    const routes = notificationSettingsRoutes({ store: createPgNotificationSettings(inIdempotentTx(db)), sessions, now: () => AT });
    const server = createServer({ db, clock: () => new Date(0), v1: createRouter(routes, { idempotency: dbIdempotency(db) }) });
    await new Promise((r) => server.listen(0, r));
    const headers = { ...auth('p1'), 'idempotency-key': 'notify-pg-1', 'content-type': 'application/json' };
    const save = () => fetch(`http://127.0.0.1:${server.address().port}${PATH}`, { method: 'PUT', headers, body: JSON.stringify(QUIET), signal: AbortSignal.timeout(5_000) }).then((r) => r.json());
    try {
      const [a, b] = await Promise.all([save(), save()]);
      assert.deepEqual([a, b], [QUIET, QUIET]);
    } finally { await new Promise((r) => server.close(r)); }
  } finally {
    await db.close();
    await done();
  }
});
