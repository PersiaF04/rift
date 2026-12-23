import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleNotification } from '../../services/workers/src/notifier/schedule.ts';

const pattern = (peaks) => Array.from({ length: 24 }, (_, h) => peaks[h] ?? 1);
const overnight = { startMinute: 22 * 60, endMinute: 7 * 60 };

test('respects per-kind toggles and weekly cap', () => {
  const base = { now: new Date('2026-06-10T14:00:00Z'), kind: 'rift_waiting', prefs: { timeZone: 'UTC', weeklyCap: 5, enabledKinds: { rift_waiting: false } }, sentThisWeek: 0 };
  assert.deepEqual(scheduleNotification(base), { action: 'skip', reason: 'kind_disabled' });
  assert.deepEqual(scheduleNotification({ ...base, kind: 'rank_up', sentThisWeek: 5 }), { action: 'skip', reason: 'weekly_cap' });
  assert.deepEqual(scheduleNotification({ ...base, kind: 'rank_up', prefs: { timeZone: 'UTC', weeklyCap: 0 } }), { action: 'skip', reason: 'weekly_cap' });
});

test('sends immediately outside quiet hours and defers overnight or same-day quiet hours', () => {
  const prefs = { timeZone: 'UTC', quietHours: overnight, weeklyCap: 10 };
  assert.deepEqual(scheduleNotification({ now: new Date('2026-06-10T12:00:00Z'), kind: 'rota_turn', prefs, sentThisWeek: 1 }), { action: 'send', sendAt: new Date('2026-06-10T12:00:00Z'), deferredBy: 'none' });
  assert.deepEqual(scheduleNotification({ now: new Date('2026-06-10T23:15:00Z'), kind: 'rota_turn', prefs, sentThisWeek: 1 }), { action: 'send', sendAt: new Date('2026-06-11T07:00:00Z'), deferredBy: 'quiet_hours' });
  const midday = { timeZone: 'UTC', quietHours: { startMinute: 13 * 60, endMinute: 15 * 60 }, weeklyCap: 10 };
  assert.deepEqual(scheduleNotification({ now: new Date('2026-06-10T13:30:00Z'), kind: 'proof_judged', prefs: midday, sentThisWeek: 0 }), { action: 'send', sendAt: new Date('2026-06-10T15:00:00Z'), deferredBy: 'quiet_hours' });
});

test('picks the highest-energy non-quiet hour; quiet hours override peaks; urgent skips deferral', () => {
  const prefs = { timeZone: 'Europe/London', quietHours: { startMinute: 22 * 60, endMinute: 7 * 60 + 30 }, weeklyCap: 10, energyPattern: pattern({ 2: 10, 7: 8, 19: 5 }) };
  // 00:15Z is 01:15 BST (quiet); peak at 02:00 is quiet, so 07:30 BST (06:30Z) wins.
  assert.deepEqual(scheduleNotification({ now: new Date('2026-07-01T00:15:00Z'), kind: 'ledger_ready', prefs, sentThisWeek: 0 }), { action: 'send', sendAt: new Date('2026-07-01T06:30:00Z'), deferredBy: 'quiet_hours' });
  // 09:00Z (10:00 BST): next morning 07:30 BST (06:30Z, 21.5h ahead) beats 19:00 BST.
  assert.deepEqual(scheduleNotification({ now: new Date('2026-07-01T09:00:00Z'), kind: 'ledger_ready', prefs, sentThisWeek: 0 }), { action: 'send', sendAt: new Date('2026-07-02T06:30:00Z'), deferredBy: 'energy_pattern' });
  assert.deepEqual(scheduleNotification({ now: new Date('2026-07-01T09:00:00Z'), kind: 'appeal_outcome', prefs, sentThisWeek: 0, urgent: true }), { action: 'send', sendAt: new Date('2026-07-01T09:00:00Z'), deferredBy: 'none' });
});

test('handles DST spring-forward overnight and nonexistent gap in America/New_York', () => {
  // 2026-03-08: 02:00 EST -> 03:00 EDT. 23:30 EST Mar 7 (04:30Z) -> 07:00 EDT Mar 8 (11:00Z, 6.5h).
  const prefs = { timeZone: 'America/New_York', quietHours: overnight, weeklyCap: 10 };
  assert.deepEqual(scheduleNotification({ now: new Date('2026-03-08T04:30:00Z'), kind: 'rota_turn', prefs, sentThisWeek: 0 }), { action: 'send', sendAt: new Date('2026-03-08T11:00:00Z'), deferredBy: 'quiet_hours' });
  // Quiet hours ending at nonexistent 02:30 clamp forward to 03:00 EDT (07:00Z).
  const gapPrefs = { timeZone: 'America/New_York', quietHours: { startMinute: 60, endMinute: 150 }, weeklyCap: 10 };
  assert.deepEqual(scheduleNotification({ now: new Date('2026-03-08T06:30:00Z'), kind: 'duel_result', prefs: gapPrefs, sentThisWeek: 0 }), { action: 'send', sendAt: new Date('2026-03-08T07:00:00Z'), deferredBy: 'quiet_hours' });
  // Peak on nonexistent hour 2 is skipped within a 12h window in favour of hour 9 (13:00Z).
  const energyGap = { timeZone: 'America/New_York', weeklyCap: 10, energyPattern: pattern({ 2: 9, 9: 6 }) };
  assert.deepEqual(scheduleNotification({ now: new Date('2026-03-08T06:30:00Z'), kind: 'rift_waiting', prefs: energyGap, sentThisWeek: 0, windowHours: 12 }), { action: 'send', sendAt: new Date('2026-03-08T13:00:00Z'), deferredBy: 'energy_pattern' });
});

test('handles DST fall-back overnight and repeated local hour in America/New_York', () => {
  // 2026-11-01: 02:00 EDT -> 01:00 EST. 23:30 EDT Oct 31 (03:30Z) -> 07:00 EST Nov 1 (12:00Z, 8.5h).
  const prefs = { timeZone: 'America/New_York', quietHours: overnight, weeklyCap: 10 };
  assert.deepEqual(scheduleNotification({ now: new Date('2026-11-01T03:30:00Z'), kind: 'rota_turn', prefs, sentThisWeek: 0 }), { action: 'send', sendAt: new Date('2026-11-01T12:00:00Z'), deferredBy: 'quiet_hours' });
  const overlap = { timeZone: 'America/New_York', quietHours: { startMinute: 0, endMinute: 90 }, weeklyCap: 10 };
  assert.equal(scheduleNotification({ now: new Date('2026-11-01T05:15:00Z'), kind: 'rota_turn', prefs: overlap, sentThisWeek: 0 }).sendAt.toISOString(), '2026-11-01T05:30:00.000Z');
  assert.equal(scheduleNotification({ now: new Date('2026-11-01T06:15:00Z'), kind: 'rota_turn', prefs: overlap, sentThisWeek: 0 }).sendAt.toISOString(), '2026-11-01T06:30:00.000Z');
});

test('works across half-hour offsets (Asia/Kolkata) and southern-hemisphere DST (Australia/Sydney)', () => {
  const kolkata = { timeZone: 'Asia/Kolkata', weeklyCap: 10, energyPattern: pattern({ 18: 9 }) };
  assert.deepEqual(scheduleNotification({ now: new Date('2026-06-10T03:30:00Z'), kind: 'rift_waiting', prefs: kolkata, sentThisWeek: 0 }), { action: 'send', sendAt: new Date('2026-06-10T12:30:00Z'), deferredBy: 'energy_pattern' });
  const sydney = { timeZone: 'Australia/Sydney', quietHours: overnight, weeklyCap: 10 };
  assert.deepEqual(scheduleNotification({ now: new Date('2026-10-03T13:00:00Z'), kind: 'rota_turn', prefs: sydney, sentThisWeek: 0 }), { action: 'send', sendAt: new Date('2026-10-03T20:00:00Z'), deferredBy: 'quiet_hours' });
});

test('rejects invalid timezone, quietHours, energyPattern or negative cap', () => {
  const now = new Date('2026-06-10T12:00:00Z');
  assert.throws(() => scheduleNotification({ now, kind: 'rota_turn', prefs: { timeZone: 'Mars/Phobos', weeklyCap: 5 }, sentThisWeek: 0 }), RangeError);
  assert.throws(() => scheduleNotification({ now, kind: 'rota_turn', prefs: { timeZone: 'UTC', weeklyCap: -1 }, sentThisWeek: 0 }), RangeError);
  assert.throws(() => scheduleNotification({ now, kind: 'rota_turn', prefs: { timeZone: 'UTC', weeklyCap: 5, quietHours: { startMinute: 0, endMinute: 1440 } }, sentThisWeek: 0 }), RangeError);
  assert.throws(() => scheduleNotification({ now, kind: 'rota_turn', prefs: { timeZone: 'UTC', weeklyCap: 5, energyPattern: [1, 2] }, sentThisWeek: 0 }), RangeError);
});

test('names the bad field for an invalid now, sentThisWeek or windowHours', () => {
  const prefs = { timeZone: 'UTC', weeklyCap: 5 };
  const now = new Date('2026-06-10T12:00:00Z');
  assert.throws(() => scheduleNotification({ now: new Date(NaN), kind: 'rota_turn', prefs, sentThisWeek: 0 }), /now must be a valid Date/);
  assert.throws(() => scheduleNotification({ now, kind: 'rota_turn', prefs, sentThisWeek: -1 }), /sentThisWeek must be >= 0/);
  assert.throws(() => scheduleNotification({ now, kind: 'rota_turn', prefs, sentThisWeek: Infinity }), /sentThisWeek must be >= 0/);
  assert.throws(() => scheduleNotification({ now, kind: 'rota_turn', prefs, sentThisWeek: 0, windowHours: 0 }), /windowHours must be > 0/);
  assert.throws(() => scheduleNotification({ now, kind: 'rota_turn', prefs: { ...prefs, energyPattern: Array(24).fill(NaN) }, sentThisWeek: 0 }), /energyPattern must have 24 finite numbers/);
});
