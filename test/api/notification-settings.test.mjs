import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationKinds } from '../../apps/mobile/src/notifications/deepLinks.ts';
import { defaultNotificationSettings, MAX_WEEKLY_CAP as APP_MAX_CAP } from '../../apps/mobile/src/notifications/settings.ts';
import {
  createPgNotificationSettings, DEFAULT_NOTIFICATION_SETTINGS, MAX_WEEKLY_CAP, NOTIFICATION_KINDS, parseNotificationSettings,
} from '../../services/api/src/notifications/index.ts';
import { freshDb, skip } from './helper.mjs';

const kinds = (off = []) => Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, !off.includes(k)]));
const OK = { quietHours: { enabled: false, startHour: 0, endHour: 23 }, kinds: kinds(['rank_up', 'duel_result']), weeklyCap: 0, smartSend: false };

test('the server knows the app’s kinds, cap and defaults', () => {
  assert.deepEqual([...NOTIFICATION_KINDS], notificationKinds.map((k) => k.kind));
  assert.equal(MAX_WEEKLY_CAP, APP_MAX_CAP);
  assert.deepEqual(DEFAULT_NOTIFICATION_SETTINGS, defaultNotificationSettings());
});

test('parseNotificationSettings keeps exactly the app shape and rejects anything else with a 422', () => {
  assert.deepEqual(parseNotificationSettings({ ...OK, extra: 1, kinds: { ...OK.kinds, made_up: true } }), OK);
  assert.deepEqual(parseNotificationSettings({ ...OK, weeklyCap: 50 }).weeklyCap, 50);
  const { rank_up: _, ...missing } = OK.kinds;
  const bad = [null, {}, { ...OK, quietHours: undefined }, { ...OK, quietHours: { ...OK.quietHours, startHour: 24 } },
    { ...OK, quietHours: { ...OK.quietHours, enabled: 'no' } }, { ...OK, kinds: missing }, { ...OK, kinds: { ...OK.kinds, rota_turn: 1 } },
    { ...OK, kinds: null }, { ...OK, weeklyCap: 51 }, { ...OK, weeklyCap: -1 }, { ...OK, weeklyCap: 2.5 }, { ...OK, smartSend: 'yes' }];
  for (const body of bad) {
    assert.throws(() => parseNotificationSettings(body), (e) => e.status === 422 && e.code === 'invalid_notification_settings', JSON.stringify(body));
  }
});

test('postgres: no row before the first save; a save upserts, keeps the kinds turned off, and the last save wins', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
  const store = createPgNotificationSettings(db);
  assert.equal(await store.get('p1'), undefined);
  assert.deepEqual(await store.put('p1', OK, Date.UTC(2026, 11, 26, 9)), OK);
  assert.deepEqual(await store.get('p1'), OK);
  assert.deepEqual((await db.query('SELECT kinds_off FROM notification_settings')).rows[0].kinds_off, ['rank_up', 'duel_result']);
  assert.deepEqual(await store.put('p1', DEFAULT_NOTIFICATION_SETTINGS, Date.UTC(2026, 11, 26, 10)), DEFAULT_NOTIFICATION_SETTINGS);
  assert.deepEqual(await store.get('p1'), DEFAULT_NOTIFICATION_SETTINGS);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM notification_settings')).rows[0].n, 1);
  await assert.rejects(store.put('nobody', OK, 0), /foreign key/);
});
