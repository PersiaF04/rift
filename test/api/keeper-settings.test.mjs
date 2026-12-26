import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgKeeperSettings, DEFAULT_KEEPER_SETTINGS, parseKeeperSettings } from '../../services/api/src/keeper/index.ts';
import { freshDb, skip } from './helper.mjs';

const OK = { tone: 'encouraging', quietHours: { enabled: false, startHour: 0, endHour: 23 } };

test('parseKeeperSettings keeps exactly the app shape and rejects anything else with a 422', () => {
  assert.deepEqual(parseKeeperSettings({ ...OK, extra: 1, quietHours: { ...OK.quietHours, extra: 2 } }), OK);
  assert.deepEqual(parseKeeperSettings(DEFAULT_KEEPER_SETTINGS), DEFAULT_KEEPER_SETTINGS);
  const bad = [null, {}, { ...OK, tone: 'hype' }, { tone: 'strict' }, { ...OK, quietHours: { ...OK.quietHours, enabled: 'yes' } },
    { ...OK, quietHours: { ...OK.quietHours, startHour: 24 } }, { ...OK, quietHours: { ...OK.quietHours, endHour: -1 } },
    { ...OK, quietHours: { ...OK.quietHours, startHour: 7.5 } }, { ...OK, quietHours: { ...OK.quietHours, endHour: '8' } }];
  for (const body of bad) {
    assert.throws(() => parseKeeperSettings(body), (e) => e.status === 422 && e.code === 'invalid_keeper_settings', JSON.stringify(body));
  }
});

test('postgres: no row before the first save; a save upserts and the last save wins', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
  const store = createPgKeeperSettings(db);
  assert.equal(await store.get('p1'), undefined);
  const first = await store.put('p1', OK, Date.UTC(2026, 11, 26, 9));
  assert.deepEqual(first, { ...OK, updatedAt: '2026-12-26T09:00:00.000Z' });
  assert.deepEqual(await store.get('p1'), first);
  const second = await store.put('p1', DEFAULT_KEEPER_SETTINGS, Date.UTC(2026, 11, 26, 10));
  assert.deepEqual(await store.get('p1'), { ...DEFAULT_KEEPER_SETTINGS, updatedAt: '2026-12-26T10:00:00.000Z' });
  assert.deepEqual(second, await store.get('p1'));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM keeper_settings')).rows[0].n, 1);
  await assert.rejects(store.put('nobody', OK, 0), /foreign key/);
});
