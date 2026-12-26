import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import { dbIdempotency, inIdempotentTx } from '../../services/api/src/idempotency.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { DB_URL, freshDb, skip } from './helper.mjs';

test('inIdempotentTx joins a keyed effect at READ COMMITTED, refuses a stricter level there, and passes it through outside', async () => {
  const seen = [];
  const q = { query: async () => ({ rows: [], rowCount: 1 }) };
  const db = { ...q, tx: async (fn, opts) => { seen.push(opts?.isolation ?? 'default'); return fn(q); } };
  const joined = inIdempotentTx(db);
  const keyed = (effect) => dbIdempotency(db)('scope', 'key-1', effect);
  assert.equal((await keyed(() => joined.tx(async () => 'ok', { isolation: 'READ COMMITTED' }))).response, 'ok');
  assert.equal((await keyed(() => joined.tx(async () => 'plain'))).response, 'plain');
  await assert.rejects(keyed(() => joined.tx(async () => 'no', { isolation: 'SERIALIZABLE' })), /SERIALIZABLE transaction can't join/);
  await assert.rejects(keyed(() => joined.tx(async () => 'no', { isolation: 'REPEATABLE READ' })), /REPEATABLE READ/);
  seen.length = 0;
  assert.equal(await joined.tx(async () => 'own', { isolation: 'SERIALIZABLE' }), 'own');
  assert.deepEqual(seen, ['SERIALIZABLE'], 'outside a keyed effect it opens its own transaction at the level asked');
});

test('postgres: on a one-connection pool, anonymous sign-in and a bearer call still answer', { skip, timeout: 20_000 }, async (t) => {
  const { schema, done } = await freshDb();
  // An insert outside the key's transaction would wait forever here for a second checkout.
  const db = createPgDb(DB_URL, { schema, max: 1 });
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'anon-pool-secret-anon-pool-secret-0' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await db.close(); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const anon = () => fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'anon-pool-1' } }).then((r) => r.json());
  const [a, b] = await Promise.all([anon(), anon()]);
  assert.equal(a.playerId, b.playerId, 'a retried key replays the first player');
  const account = await fetch(url('/v1/account'), { headers: { authorization: `Bearer ${a.token}` } }).then((r) => r.json());
  assert.deepEqual(account, { playerId: a.playerId, anonymous: true });
  assert.equal((await db.query('SELECT count(*)::int AS n FROM players')).rows[0].n, 1);
});

test('postgres: on a one-connection pool, every keyed route that reads or writes the database still answers', { skip, timeout: 30_000 }, async (t) => {
  const { schema, done } = await freshDb();
  const db = createPgDb(DB_URL, { schema, max: 1 });
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'keyed-pool-secret-keyed-pool-secret-0' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await db.close(); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { token } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'keyed-anon-1' } }).then((r) => r.json());
  const send = (method, path, body, key) => fetch(url(path), {
    method, body: body && JSON.stringify(body), headers: { authorization: `Bearer ${token}`, 'idempotency-key': key, 'content-type': 'application/json' },
  }).then(async (r) => [r.status, await r.json()]);
  const keeper = { tone: 'encouraging', quietHours: { enabled: false, startHour: 21, endHour: 6 } };
  assert.equal((await send('PUT', '/v1/keeper/settings', keeper, 'keyed-keeper-1'))[1].tone, 'encouraging');
  const [profileStatus, profile] = await send('PUT', '/v1/player/profile', { handle: 'rook_7', timezone: 'Europe/London', energyPattern: 'evening' }, 'keyed-profile-1');
  assert.deepEqual([profileStatus, profile.handle, profile.rank], [200, 'rook_7', 'E'], 'the profile reads its rank from the progress reader');
  const [trialStatus, trial] = await send('POST', '/v1/player/rank-trial', undefined, 'keyed-trial-1');
  assert.deepEqual([trialStatus, trial.error?.code], [409, 'below_threshold'], 'a new player is refused after the progress read, not left hanging');
});
