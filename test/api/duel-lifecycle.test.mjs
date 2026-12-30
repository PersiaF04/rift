import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DUEL_ACCEPT_WINDOW_MS, acceptDeadline, scoringWindow, transitionDuel,
} from '../../services/api/src/modules/social/duel-lifecycle.ts';

const HOUR = 60 * 60 * 1000;
const START = Date.UTC(2026, 11, 28); // Monday 2026-W53 00:00 UTC
const END = START + 168 * HOUR;
const pending = (over = {}) => ({
  status: 'pending', challengerId: 'c', opponentId: 'o', createdAt: START + 10 * HOUR,
  periodStart: START, periodEnd: END, ...over,
});
const active = (over = {}) => pending({ status: 'active', acceptedAt: START + 12 * HOUR, ...over });

test('a pending duel expires 24 h after creation, or at period end when that is sooner', () => {
  assert.equal(acceptDeadline(pending()), START + 10 * HOUR + DUEL_ACCEPT_WINDOW_MS);
  assert.equal(acceptDeadline(pending({ createdAt: END - 2 * HOUR })), END);
});

test('only the opponent accepts, before the deadline, and scoring starts at acceptance', () => {
  const at = START + 20 * HOUR;
  const res = transitionDuel(pending(), { type: 'accept', by: 'o' }, at);
  assert.deepEqual(res, { ok: true, duel: { ...pending(), status: 'active', acceptedAt: at } });
  assert.deepEqual(scoringWindow(res.duel), { start: at, end: END });
  assert.deepEqual(transitionDuel(pending(), { type: 'accept', by: 'c' }, at), { ok: false, reason: 'wrong_party' });
  const late = acceptDeadline(pending());
  assert.deepEqual(transitionDuel(pending(), { type: 'accept', by: 'o' }, late), { ok: false, reason: 'expired' });
});

test('scoring never starts before the period, and a pending duel has no window', () => {
  assert.deepEqual(scoringWindow(active({ acceptedAt: START - HOUR })), { start: START, end: END });
  assert.equal(scoringWindow(pending()), null);
});

test('the opponent declines and the challenger cancels, each only while pending', () => {
  const at = START + 11 * HOUR;
  assert.deepEqual(transitionDuel(pending(), { type: 'decline', by: 'o' }, at),
    { ok: true, duel: { ...pending(), status: 'declined', endedAt: at } });
  assert.deepEqual(transitionDuel(pending(), { type: 'decline', by: 'c' }, at), { ok: false, reason: 'wrong_party' });
  assert.deepEqual(transitionDuel(pending(), { type: 'cancel', by: 'c' }, at),
    { ok: true, duel: { ...pending(), status: 'cancelled', endedAt: at } });
  assert.deepEqual(transitionDuel(pending(), { type: 'cancel', by: 'o' }, at), { ok: false, reason: 'wrong_party' });
  assert.deepEqual(transitionDuel(active(), { type: 'cancel', by: 'c' }, at), { ok: false, reason: 'not_pending' });
});

test('expire lapses an unaccepted duel only once its deadline has passed', () => {
  const deadline = acceptDeadline(pending());
  assert.deepEqual(transitionDuel(pending(), { type: 'expire' }, deadline - 1), { ok: false, reason: 'not_expired' });
  assert.deepEqual(transitionDuel(pending(), { type: 'expire' }, deadline),
    { ok: true, duel: { ...pending(), status: 'expired', endedAt: deadline } });
  assert.deepEqual(transitionDuel(active(), { type: 'expire' }, deadline), { ok: false, reason: 'not_pending' });
});

test('a forfeit, a block or an account deletion during an active duel hands the opponent the win', () => {
  const at = START + 30 * HOUR;
  for (const type of ['forfeit', 'block', 'deleteAccount']) {
    assert.deepEqual(transitionDuel(active(), { type, by: 'c' }, at),
      { ok: true, duel: { ...active(), status: 'forfeited', endedAt: at, winnerId: 'o' } });
    assert.deepEqual(transitionDuel(active(), { type, by: 'o' }, at).duel.winnerId, 'c');
    assert.deepEqual(transitionDuel(pending(), { type, by: 'c' }, at), { ok: false, reason: 'not_active' });
  }
  assert.deepEqual(transitionDuel(active(), { type: 'forfeit', by: 'c' }, END), { ok: false, reason: 'not_active' });
});

test('outsiders change nothing and terminal duels never move', () => {
  assert.deepEqual(transitionDuel(pending(), { type: 'accept', by: 'x' }, START + 11 * HOUR),
    { ok: false, reason: 'not_participant' });
  for (const status of ['declined', 'cancelled', 'expired', 'settled', 'forfeited']) {
    assert.deepEqual(transitionDuel(pending({ status }), { type: 'accept', by: 'o' }, START + 11 * HOUR),
      { ok: false, reason: 'not_pending' });
    assert.deepEqual(transitionDuel(pending({ status }), { type: 'forfeit', by: 'c' }, START + 11 * HOUR),
      { ok: false, reason: 'not_active' });
  }
});
