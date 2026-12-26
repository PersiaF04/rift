import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { keeperSettingsRoutes } from '../../services/api/src/keeper/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('keeper-secret-keeper-secret-keeper-0', () => 0);
const AT = Date.UTC(2026, 11, 26, 9);
const ENCOURAGING = { tone: 'encouraging', quietHours: { enabled: false, startHour: 21, endHour: 6 } };
const memoryStore = () => {
  const rows = new Map();
  return { puts: 0, async get(p) { return rows.get(p); }, async put(p, input, at) { this.puts++; const s = { ...input, updatedAt: new Date(at).toISOString() }; rows.set(p, s); return s; } };
};
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });

test('GET serves strict defaults stamped at the epoch until a PUT; PUT stores, replays its key and is per player', () => {
  const store = memoryStore();
  return withV1(keeperSettingsRoutes({ store, sessions, now: () => AT }), async (call) => {
    const get = (player) => call('/v1/keeper/settings', { method: 'GET', headers: auth(player) });
    const put = (player, body, key) => call('/v1/keeper/settings', { method: 'PUT', body: JSON.stringify(body), headers: { ...auth(player), 'idempotency-key': key } });
    assert.deepEqual(await get('p1'), { status: 200, body: { tone: 'strict', quietHours: { enabled: true, startHour: 22, endHour: 8 }, updatedAt: '1970-01-01T00:00:00.000Z' } });
    const saved = { ...ENCOURAGING, updatedAt: new Date(AT).toISOString() };
    assert.deepEqual(await put('p1', ENCOURAGING, 'keeper-key-1'), { status: 200, body: saved });
    assert.deepEqual(await put('p1', { ...ENCOURAGING, tone: 'strict' }, 'keeper-key-1'), { status: 200, body: saved });
    assert.equal(store.puts, 1);
    assert.deepEqual((await get('p1')).body, saved);
    assert.equal((await get('p2')).body.tone, 'strict');
  });
});

test('keeper settings need a bearer token; a bad body is a 422 and stores nothing', () => {
  const store = memoryStore();
  return withV1(keeperSettingsRoutes({ store, sessions, now: () => AT }), async (call) => {
    assert.equal((await call('/v1/keeper/settings', { method: 'GET' })).status, 401);
    assert.equal((await call('/v1/keeper/settings', { method: 'PUT', body: JSON.stringify(ENCOURAGING), headers: { 'idempotency-key': 'keeper-key-2' } })).status, 401);
    const bad = await call('/v1/keeper/settings', { method: 'PUT', body: '{"tone":"hype"}', headers: { ...auth('p1'), 'idempotency-key': 'keeper-key-3' } });
    assert.deepEqual([bad.status, bad.body.error.code], [422, 'invalid_keeper_settings']);
    assert.equal(store.puts, 0);
  });
});

test('postgres: createV1 mounts keeper settings for a signed-in player', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'keeper-wiring-secret-keeper-wiring-0' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { token } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'keeper-anon-1' } }).then((r) => r.json());
  const headers = { authorization: `Bearer ${token}`, 'idempotency-key': 'keeper-put-1', 'content-type': 'application/json' };
  const put = await fetch(url('/v1/keeper/settings'), { method: 'PUT', headers, body: JSON.stringify(ENCOURAGING) }).then((r) => r.json());
  assert.deepEqual(put, { ...ENCOURAGING, updatedAt: new Date(AT).toISOString() });
  assert.deepEqual(await fetch(url('/v1/keeper/settings'), { headers: { authorization: headers.authorization } }).then((r) => r.json()), put);
});
