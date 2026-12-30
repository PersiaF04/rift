import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DuelPairTakenError, applyDuelEvent, createPgDuelStore, createWeeklyDuel, expireLapsedDuels, settleWeeklyDuel,
} from '../../services/api/src/modules/social/index.ts';
import { loadMigrations, runMigrations } from '../../services/api/src/db/migrate.ts';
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

test('pg create is idempotent by key, one open duel per pair a week, and a key belongs to its challenger', { skip }, (t) => withStore(t, async ({ deps }) => {
  const first = await createWeeklyDuel(deps, input());
  assert.deepEqual(first, { ...input(), id: first.id, status: 'pending', createdAt: MON });
  const retries = await Promise.all([1, 2, 3].map(() => createWeeklyDuel(deps, input())));
  assert.ok(retries.every((d) => d.id === first.id));
  await assert.rejects(createWeeklyDuel(deps, input({ challengerId: 'p2', opponentId: 'p1', idempotencyKey: 'k2' })), DuelPairTakenError);
  const other = await createWeeklyDuel(deps, input({ challengerId: 'p3', opponentId: 'p4' }));
  assert.notEqual(other.id, first.id, 'the same key from another challenger is their own duel');
  // Another week is a new duel for the same pair.
  assert.notEqual((await createWeeklyDuel(deps, input({ weekKey: '2026-W52', endsAt: NEXT_MON + 7 * 86_400_000, idempotencyKey: 'k3' }))).id, first.id);
}));

test('pg settlement counts only XP granted inside the ISO week and decides once under a race', { skip }, (t) => withStore(t, async ({ db, deps, grant, at }) => {
  const duel = await createWeeklyDuel(deps, input());
  await assert.rejects(settleWeeklyDuel(deps, duel.id), /pending, not active/);
  assert.equal((await applyDuelEvent(deps, duel.id, { type: 'accept', by: 'p2' })).ok, true);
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
  const settled = await deps.store.tx('SERIALIZABLE', (tx) => tx.lockDuel(duel.id));
  assert.deepEqual(settled, { ...duel, status: 'settled', acceptedAt: MON, endedAt: NEXT_MON, winnerId: 'p1' });
}));

test('pg settlement of equal weekly XP is a tie with no winner', { skip }, (t) => withStore(t, async ({ deps, at }) => {
  const duel = await createWeeklyDuel(deps, input());
  await applyDuelEvent(deps, duel.id, { type: 'accept', by: 'p2' });
  at(NEXT_MON);
  const { result } = await settleWeeklyDuel(deps, duel.id);
  assert.deepEqual([result.challengerXp, result.opponentXp, result.winnerId, result.outcome], [0, 0, null, 'tie']);
  assert.deepEqual(await deps.store.tx('SERIALIZABLE', (tx) => tx.lockDuel(duel.id)), { ...duel, status: 'settled', acceptedAt: MON, endedAt: NEXT_MON });
  assert.deepEqual((await settleWeeklyDuel(deps, duel.id)).result, result);
}));

test('pg lifecycle: a forfeit stores the winner and end time, a refusal changes nothing, and a forfeited duel never settles', { skip }, (t) => withStore(t, async ({ db, deps, at }) => {
  const duel = await createWeeklyDuel(deps, input());
  at(MON + 3_600_000);
  assert.equal((await applyDuelEvent(deps, duel.id, { type: 'accept', by: 'p2' })).ok, true);
  assert.deepEqual(await applyDuelEvent(deps, duel.id, { type: 'accept', by: 'p2' }), { ok: false, reason: 'not_pending' });
  assert.deepEqual(await applyDuelEvent(deps, duel.id, { type: 'forfeit', by: 'p3' }), { ok: false, reason: 'not_participant' });
  const res = await applyDuelEvent(deps, duel.id, { type: 'forfeit', by: 'p1' });
  assert.deepEqual([res.ok, res.duel.status, res.duel.winnerId], [true, 'forfeited', 'p2']);
  const { rows } = await db.query(`SELECT status, winner_id, round(extract(epoch from ended_at) * 1000)::float8 AS ended_ms,
    round(extract(epoch from accepted_at) * 1000)::float8 AS accepted_ms FROM weekly_duels WHERE id = $1`, [duel.id]);
  assert.deepEqual(rows[0], { status: 'forfeited', winner_id: 'p2', ended_ms: MON + 3_600_000, accepted_ms: MON + 3_600_000 });
  assert.deepEqual(await applyDuelEvent(deps, duel.id, { type: 'forfeit', by: 'p2' }), { ok: false, reason: 'not_active' });
  at(NEXT_MON);
  await assert.rejects(settleWeeklyDuel(deps, duel.id), /forfeited, not active/);
}));

test('pg lifecycle: a pending duel accepted by the opponent becomes active with its acceptance time', { skip }, (t) => withStore(t, async ({ deps, at }) => {
  const duel = await createWeeklyDuel(deps, input());
  at(MON + 7_200_000);
  const results = await Promise.all([1, 2, 3].map(() => applyDuelEvent(deps, duel.id, { type: 'accept', by: 'p2' })));
  assert.deepEqual(results.map((r) => r.ok), [true, false, false], 'one accept wins the row lock; the rest see an active duel');
  const stored = (await deps.store.tx('SERIALIZABLE', (tx) => tx.lockDuel(duel.id)));
  assert.deepEqual(stored, { ...duel, status: 'active', acceptedAt: MON + 7_200_000 });
}));

test('pg settlement scores only XP granted from the opponent\'s acceptance onwards', { skip }, (t) => withStore(t, async ({ deps, grant, at }) => {
  const duel = await createWeeklyDuel(deps, input());
  await grant('p1', MON + 3_600_000, 300);
  await grant('p2', MON + 3_600_000, 50);
  at(MON + 7_200_000);
  await applyDuelEvent(deps, duel.id, { type: 'accept', by: 'p2' });
  await grant('p1', MON + 7_200_000, 10);
  await grant('p2', MON + 8_000_000, 40);
  at(NEXT_MON);
  const { result } = await settleWeeklyDuel(deps, duel.id);
  assert.deepEqual([result.challengerXp, result.opponentXp, result.winnerId], [10, 40, 'p2']);
}));

test('pg backfill migration gives a duel settled before it its result\'s end time and winner', { skip }, async (t) => {
  const { db, done } = await freshDb({ migrate: false });
  t.after(done);
  const files = await loadMigrations();
  await runMigrations(db, files.filter((f) => f.name <= 'duels_lifecycle.sql'));
  for (const [id, winner] of [['d1', 'p1'], ['d2', null]]) {
    await db.query(`INSERT INTO weekly_duels (id, week_key, challenger_id, opponent_id, ends_at, status, idempotency_key)
      VALUES ($1, '2026-W51', 'p1', $3, $2, 'settled', $1)`, [id, new Date(NEXT_MON), `o-${id}`]);
    await db.query('INSERT INTO duel_results (duel_id, challenger_xp, opponent_xp, winner_id, decided_at) VALUES ($1, 1, 0, $2, $3)',
      [id, winner, new Date(NEXT_MON)]);
  }
  await runMigrations(db, files);
  const { rows } = await db.query(`SELECT id, winner_id, round(extract(epoch from ended_at) * 1000)::float8 AS ended_ms
    FROM weekly_duels ORDER BY id`);
  assert.deepEqual(rows, [{ id: 'd1', winner_id: 'p1', ended_ms: NEXT_MON }, { id: 'd2', winner_id: null, ended_ms: NEXT_MON }]);
});

test('pg create expires the pair\'s lapsed pending challenge, and only once its accept deadline has passed', { skip }, (t) => withStore(t, async ({ db, deps, at }) => {
  const first = await createWeeklyDuel(deps, input());
  at(MON + 86_400_000 - 1);
  await assert.rejects(createWeeklyDuel(deps, input({ challengerId: 'p2', opponentId: 'p1', idempotencyKey: 'k2' })), DuelPairTakenError);
  at(MON + 86_400_000);
  const second = await createWeeklyDuel(deps, input({ challengerId: 'p2', opponentId: 'p1', idempotencyKey: 'k3' }));
  assert.equal(second.status, 'pending');
  const { rows } = await db.query(`SELECT id, status, round(extract(epoch from ended_at) * 1000)::float8 AS ended_ms FROM weekly_duels ORDER BY ended_ms NULLS LAST`);
  assert.deepEqual(rows, [{ id: first.id, status: 'expired', ended_ms: MON + 86_400_000 }, { id: second.id, status: 'pending', ended_ms: null }]);
  assert.deepEqual(await applyDuelEvent(deps, first.id, { type: 'accept', by: 'p2' }), { ok: false, reason: 'not_pending' });
}));

test('pg sweep expires every lapsed pending duel once, oldest first and in batches, and leaves accepted or fresh ones', { skip }, (t) => withStore(t, async ({ db, store, deps, at }) => {
  const DAY = 86_400_000;
  const old = await createWeeklyDuel(deps, input());
  at(MON + 1000);
  const older2 = await createWeeklyDuel(deps, input({ challengerId: 'p3', opponentId: 'p4', idempotencyKey: 'k2' }));
  const taken = await createWeeklyDuel(deps, input({ challengerId: 'p5', opponentId: 'p6', idempotencyKey: 'k3' }));
  assert.equal((await applyDuelEvent(deps, taken.id, { type: 'accept', by: 'p6' })).ok, true);
  at(MON + 2 * DAY);
  const fresh = await createWeeklyDuel(deps, input({ challengerId: 'p7', opponentId: 'p8', idempotencyKey: 'k4' }));
  // Near the week's end the deadline is `ends_at`, not 24 h after creation.
  at(NEXT_MON - 1000);
  const late = await createWeeklyDuel(deps, input({ challengerId: 'p9', opponentId: 'p10', idempotencyKey: 'k5' }));
  at(MON + DAY);
  assert.deepEqual(await store.lapsedPending(MON + DAY, 10), [old.id], 'exactly 24 h after creation the challenge has lapsed');
  at(MON + 3 * DAY + 1000);
  assert.deepEqual(await store.lapsedPending(MON + 3 * DAY + 1000, 10), [old.id, older2.id, fresh.id]);
  assert.equal(await expireLapsedDuels(deps, 2), 2, 'one sweep expires at most its limit');
  assert.equal(await expireLapsedDuels(deps), 1);
  assert.equal(await expireLapsedDuels(deps), 0, 'a second sweep finds nothing');
  at(NEXT_MON);
  assert.equal(await expireLapsedDuels(deps), 1, 'a challenge sent in the week\'s last day lapses at the week\'s end');
  const { rows } = await db.query(`SELECT id, status, round(extract(epoch from ended_at) * 1000)::float8 AS ended_ms FROM weekly_duels ORDER BY id`);
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, [r.status, r.ended_ms]])), {
    [old.id]: ['expired', MON + 3 * DAY + 1000], [older2.id]: ['expired', MON + 3 * DAY + 1000], [taken.id]: ['active', null],
    [fresh.id]: ['expired', MON + 3 * DAY + 1000], [late.id]: ['expired', NEXT_MON],
  });
}));

test('pg sweep racing a last-moment accept: whichever takes the row lock first wins, and the other changes nothing', { skip }, (t) => withStore(t, async ({ db, store, deps }) => {
  // Each accept is sent a millisecond before its duel's deadline and the sweep runs at it, so either may commit first.
  const accepter = { store, now: () => MON + 86_400_000 - 1 }, sweeper = { store, now: () => MON + 86_400_000 };
  for (const n of [1, 2, 3, 4, 5]) {
    const duel = await createWeeklyDuel(deps, input({ challengerId: `a${n}`, opponentId: `b${n}`, idempotencyKey: `race-${n}` }));
    const [expired, accept] = await Promise.all([expireLapsedDuels(sweeper), applyDuelEvent(accepter, duel.id, { type: 'accept', by: `b${n}` })]);
    const { rows: [{ status }] } = await db.query('SELECT status FROM weekly_duels WHERE id = $1', [duel.id]);
    assert.equal(expired + (accept.ok ? 1 : 0), 1, 'exactly one of them changes the duel');
    assert.equal(status, accept.ok ? 'active' : 'expired');
  }
}));
