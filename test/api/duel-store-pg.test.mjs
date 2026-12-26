import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DuelKeyConflictError, DuelPairTakenError, createPgDuelStore, createWeeklyDuel, settleWeeklyDuel,
} from '../../services/api/src/modules/social/index.ts';
import { freshDb, skip } from './helper.mjs';

// 2026-W51 runs from Monday 14 Dec 00:00 UTC to Monday 21 Dec 00:00 UTC.
const MON = Date.UTC(2026, 11, 14), NEXT_MON = Date.UTC(2026, 11, 21);
const input = (over = {}) => ({ weekKey: '2026-W51', challengerId: 'p1', opponentId: 'p2', endsAt: NEXT_MON, idempotencyKey: 'k1', ...over });

async function withStore(t, fn) {
  const { db, done } = await freshDb();
  t.after(done);
  let now = MON, n = 0;
  const store = createPgDuelStore(db);
  const grant = (playerId, at, xp) => db.query("INSERT INTO xp_grants (proof_id, player_id, xp, source, granted_at) VALUES ($1, $2, $3, 'verdict', $4)",
    [`pf-${++n}`, playerId, xp, new Date(at)]);
  await fn({ db, store, grant, deps: { store, now: () => now, id: () => `duel-${++n}` }, at: (ms) => { now = ms; } });
}

test('pg create is idempotent by key, one duel per pair a week, and a key never returns another challenger\'s duel', { skip }, (t) => withStore(t, async ({ deps }) => {
  const first = await createWeeklyDuel(deps, input());
  assert.deepEqual(first, { ...input(), id: first.id, status: 'active' });
  const retries = await Promise.all([1, 2, 3].map(() => createWeeklyDuel(deps, input())));
  assert.ok(retries.every((d) => d.id === first.id));
  await assert.rejects(createWeeklyDuel(deps, input({ challengerId: 'p2', opponentId: 'p1', idempotencyKey: 'k2' })), DuelPairTakenError);
  await assert.rejects(createWeeklyDuel(deps, input({ challengerId: 'p3', opponentId: 'p4' })), DuelKeyConflictError);
  // Another week is a new duel for the same pair.
  assert.notEqual((await createWeeklyDuel(deps, input({ weekKey: '2026-W52', endsAt: NEXT_MON + 7 * 86_400_000, idempotencyKey: 'k3' }))).id, first.id);
}));

test('pg settlement counts only XP granted inside the ISO week and decides once under a race', { skip }, (t) => withStore(t, async ({ db, deps, grant, at }) => {
  const duel = await createWeeklyDuel(deps, input());
  await grant('p1', MON - 1, 500);
  await grant('p1', MON, 40);
  await grant('p1', NEXT_MON - 1, 60);
  await grant('p2', MON + 3_600_000, 90);
  await grant('p2', NEXT_MON, 500);
  await assert.rejects(settleWeeklyDuel(deps, duel.id), /not ended/);
  at(NEXT_MON);
  const outcomes = await Promise.all([1, 2, 3, 4].map(() => settleWeeklyDuel(deps, duel.id)));
  assert.equal(outcomes.filter((o) => o.decided).length, 1);
  const expected = { duelId: duel.id, weekKey: '2026-W51', challengerId: 'p1', opponentId: 'p2', challengerXp: 100, opponentXp: 90,
    winnerId: 'p1', outcome: 'challenger', decidedAt: new Date(NEXT_MON).toISOString(), isolation: 'SERIALIZABLE' };
  for (const { result } of outcomes) assert.deepEqual(result, expected);
  assert.deepEqual((await settleWeeklyDuel(deps, duel.id)), { result: expected, decided: false });
  const outbox = await db.query("SELECT topic, payload FROM outbox WHERE topic = 'duel.decided'");
  assert.deepEqual(outbox.rows.map((r) => [r.topic, r.payload]), [['duel.decided', expected]]);
  assert.equal((await db.query('SELECT status FROM weekly_duels WHERE id = $1', [duel.id])).rows[0].status, 'settled');
}));

test('pg settlement of equal weekly XP is a tie with no winner', { skip }, (t) => withStore(t, async ({ deps, at }) => {
  const duel = await createWeeklyDuel(deps, input());
  at(NEXT_MON);
  const { result } = await settleWeeklyDuel(deps, duel.id);
  assert.deepEqual([result.challengerXp, result.opponentXp, result.winnerId, result.outcome], [0, 0, null, 'tie']);
  assert.deepEqual((await settleWeeklyDuel(deps, duel.id)).result, result);
}));
