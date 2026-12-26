import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgPlayerHandles, createPgProfileStore, parseProfile } from '../../services/api/src/profile/index.ts';
import { freshDb, skip } from './helper.mjs';

const OK = { handle: 'rook_7', timezone: 'Europe/London', energyPattern: 'evening' };

test('parseProfile keeps the app shape, trims and lower-cases the handle as the app does, and 422s anything else', () => {
  assert.deepEqual(parseProfile({ ...OK, rank: 'S', extra: 1 }), OK);
  assert.deepEqual(parseProfile({ handle: '  Rook_7 ', timezone: ' Europe/London ', energyPattern: 'evening' }), OK);
  assert.equal(parseProfile({ ...OK, handle: 'abc' }).handle, 'abc');
  assert.equal(parseProfile({ ...OK, handle: 'a'.repeat(20) }).handle, 'a'.repeat(20));
  const bad = [null, {}, { ...OK, handle: 'ab' }, { ...OK, handle: 'a'.repeat(21) }, { ...OK, handle: '7rook' }, { ...OK, handle: 'ro ok' },
    { ...OK, handle: 7 }, { ...OK, timezone: 'Mars/Olympus' }, { ...OK, timezone: '' }, { ...OK, timezone: 1 },
    { ...OK, energyPattern: 'dawn' }, { handle: OK.handle, timezone: OK.timezone }];
  for (const body of bad) {
    assert.throws(() => parseProfile(body), (e) => e.status === 422 && e.code === 'invalid_profile', JSON.stringify(body));
  }
});

test('postgres: no row before the first save; a save upserts and the last save wins', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
  const store = createPgProfileStore(db);
  assert.equal(await store.get('p1'), undefined);
  assert.deepEqual(await store.put('p1', OK, Date.UTC(2026, 11, 26, 9)), OK);
  assert.deepEqual(await store.get('p1'), OK);
  const next = { handle: 'rook', timezone: 'Asia/Tokyo', energyPattern: 'morning' };
  assert.deepEqual(await store.put('p1', next, Date.UTC(2026, 11, 26, 10)), next);
  assert.deepEqual(await store.get('p1'), next);
  const { rows } = await db.query('SELECT count(*)::int AS n, max(updated_at) AS at FROM player_profiles');
  assert.deepEqual([rows[0].n, rows[0].at.toISOString()], [1, '2026-12-26T10:00:00.000Z']);
  await assert.rejects(store.put('nobody', OK, 0), /foreign key/);
  await assert.rejects(store.put('p1', { ...OK, handle: 'X' }, 0), /check constraint/, 'the table enforces the handle rule too');
  await db.query("DELETE FROM players WHERE id = 'p1'");
  assert.equal(await store.get('p1'), undefined, 'a deleted player takes their profile with them');
});

test('postgres: a handle names one player; taking another player\'s is a 409 and findByHandle finds its owner', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now()), ('p2', 'anonymous', now())");
  const store = createPgProfileStore(db), handles = createPgPlayerHandles(db);
  await store.put('p1', OK, 0);
  await assert.rejects(store.put('p2', parseProfile({ ...OK, handle: ' ROOK_7 ' }), 0), (e) => e.status === 409 && e.code === 'handle_taken');
  assert.equal(await store.get('p2'), undefined, 'the refused save stored nothing');
  assert.deepEqual(await store.put('p1', { ...OK, timezone: 'Asia/Tokyo' }, 1), { ...OK, timezone: 'Asia/Tokyo' }, 'keeping your own handle is fine');
  assert.deepEqual(await handles.findByHandle('rook_7'), { id: 'p1', handle: 'rook_7' });
  assert.equal(await handles.findByHandle('nobody'), null);
  await store.put('p1', { ...OK, handle: 'rook' }, 2);
  assert.deepEqual(await store.put('p2', OK, 3), OK, 'a handle given up is free again');
  assert.deepEqual(await handles.findByHandle('rook_7'), { id: 'p2', handle: 'rook_7' });
});
