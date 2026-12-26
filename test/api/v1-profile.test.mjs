import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { profileRoutes } from '../../services/api/src/profile/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('profile-secret-profile-secret-prof-0', () => 0);
const AT = Date.UTC(2026, 11, 26, 9);
const ROOK = { handle: 'rook_7', timezone: 'Europe/London', energyPattern: 'evening' };
const memoryStore = () => {
  const rows = new Map();
  return { puts: 0, async get(p) { return rows.get(p); }, async put(p, input) { this.puts++; rows.set(p, input); return input; } };
};
const progress = { async read(p) { return p === 'ghost' ? null : { rank: p === 'p1' ? 'C' : 'E', totalXp: 0, stats: {}, openTrial: false }; } };
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });
const routes = (store) => profileRoutes({ store, progress, sessions, now: () => AT });

test('GET is null until a PUT; PUT stores the parsed profile with the derived rank, replays its key and is per player', () => {
  const store = memoryStore();
  return withV1(routes(store), async (call) => {
    const get = (player) => call('/v1/player/profile', { method: 'GET', headers: auth(player) });
    const put = (player, body, key) => call('/v1/player/profile', { method: 'PUT', body: JSON.stringify(body), headers: { ...auth(player), 'idempotency-key': key } });
    assert.deepEqual(await get('p1'), { status: 200, body: null });
    const saved = { ...ROOK, rank: 'C' };
    assert.deepEqual(await put('p1', { ...ROOK, handle: ' Rook_7 ', rank: 'S' }, 'profile-key-1'), { status: 200, body: saved });
    assert.deepEqual(await put('p1', { ...ROOK, handle: 'other' }, 'profile-key-1'), { status: 200, body: saved });
    assert.equal(store.puts, 1);
    assert.deepEqual(await get('p1'), { status: 200, body: saved });
    assert.equal((await get('p2')).body, null);
    assert.deepEqual((await put('p2', ROOK, 'profile-key-2')).body.rank, 'E');
  });
});

test('the profile needs a bearer token; a bad body is a 422 and an unknown player a 404, storing nothing', () => {
  const store = memoryStore();
  return withV1(routes(store), async (call) => {
    assert.equal((await call('/v1/player/profile', { method: 'GET' })).status, 401);
    assert.equal((await call('/v1/player/profile', { method: 'PUT', body: JSON.stringify(ROOK), headers: { 'idempotency-key': 'profile-key-3' } })).status, 401);
    const bad = await call('/v1/player/profile', { method: 'PUT', body: '{"handle":"x"}', headers: { ...auth('p1'), 'idempotency-key': 'profile-key-4' } });
    assert.deepEqual([bad.status, bad.body.error.code], [422, 'invalid_profile']);
    assert.equal(store.puts, 0);
    await store.put('ghost', ROOK);
    assert.equal((await call('/v1/player/profile', { method: 'GET', headers: auth('ghost') })).status, 404);
  });
});

test('postgres: createV1 mounts the profile for a signed-in player, rank E before any trial', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'profile-wiring-secret-profile-wire-0' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { token } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'profile-anon-1' } }).then((r) => r.json());
  const authorization = `Bearer ${token}`;
  assert.equal(await fetch(url('/v1/player/profile'), { headers: { authorization } }).then((r) => r.json()), null);
  const headers = { authorization, 'idempotency-key': 'profile-put-1', 'content-type': 'application/json' };
  const put = await fetch(url('/v1/player/profile'), { method: 'PUT', headers, body: JSON.stringify(ROOK) }).then((r) => r.json());
  assert.deepEqual(put, { ...ROOK, rank: 'E' });
  assert.deepEqual(await fetch(url('/v1/player/profile'), { headers: { authorization } }).then((r) => r.json()), put);
});
