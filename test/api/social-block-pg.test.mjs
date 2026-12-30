import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDuelEvent, createPgDuelOpponents, createPgDuelStore, createWeeklyDuel, pgBlockPlayer } from '../../services/api/src/modules/social/index.ts';
import { randomBytes, randomUUID } from 'node:crypto';
import { createHousehold, createHouseholdInvite, joinHousehold, leaveHouseholdPg } from '../../services/api/src/modules/households/index.ts';
import { freshDb, skip } from './helper.mjs';

// 2026-W51 runs from Monday 14 Dec 00:00 UTC to Monday 21 Dec 00:00 UTC.
const MON = Date.UTC(2026, 11, 14), NEXT_MON = Date.UTC(2026, 11, 21), NOON = MON + 43_200_000;

async function withDb(t, fn) {
  const { db, done } = await freshDb();
  t.after(done);
  let n = 0;
  const deps = { store: createPgDuelStore(db), now: () => MON + 1000, id: () => `duel-${++n}` };
  const duel = (challengerId, opponentId) => createWeeklyDuel(deps, { weekKey: '2026-W51', challengerId, opponentId, endsAt: NEXT_MON, idempotencyKey: `k-${++n}` });
  const status = async (id) => (await db.query('SELECT status, winner_id FROM weekly_duels WHERE id = $1', [id])).rows[0];
  await fn({ db, deps, duel, status });
}

test('pg block inserts the block and forfeits the pair\'s active duel to the blocked player, and nothing else', { skip }, (t) => withDb(t, async ({ db, deps, duel, status }) => {
  const active = await duel('p2', 'p1');
  assert.equal((await applyDuelEvent(deps, active.id, { type: 'accept', by: 'p1' })).ok, true);
  const otherPair = await duel('p1', 'p3');
  assert.equal((await applyDuelEvent(deps, otherPair.id, { type: 'accept', by: 'p3' })).ok, true);
  const pending = await duel('p4', 'p1');
  assert.deepEqual(await pgBlockPlayer(db, 'p1', 'p2', () => NOON), { forfeited: [active.id] });
  assert.deepEqual(await status(active.id), { status: 'forfeited', winner_id: 'p2' });
  assert.deepEqual(await status(otherPair.id), { status: 'active', winner_id: null });
  assert.deepEqual(await status(pending.id), { status: 'pending', winner_id: null });
  const { rows } = await db.query('SELECT blocker_id, blocked_id, round(extract(epoch from created_at) * 1000)::float8 AS at FROM player_blocks');
  assert.deepEqual(rows, [{ blocker_id: 'p1', blocked_id: 'p2', at: NOON }]);
  assert.deepEqual(await pgBlockPlayer(db, 'p1', 'p2', () => NOON + 1), { forfeited: [] }, 'a repeat block changes nothing');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM player_blocks')).rows[0].n, 1);
  await assert.rejects(pgBlockPlayer(db, 'p1', 'p1', () => NOON), /cannot block yourself/);
}));

test('pg block takes the friendship row lock: a challenge check in flight finishes first, and the next one sees the block', { skip }, (t) => withDb(t, async ({ db }) => {
  for (const id of ['p1', 'p2']) await db.query("INSERT INTO players (id, status, created_at) VALUES ($1, 'claimed', now())", [id]);
  await db.query("INSERT INTO friendships (player_a, player_b, status, requester_id, idempotency_key, created_at) VALUES ('p1', 'p2', 'accepted', 'p1', 'f1', now())");
  let finish, blocked = false;
  const inFlight = new Promise((r) => { finish = r; });
  // A challenge's transaction holds the row FOR SHARE (createPgDuelOpponents) until it commits the duel.
  const challenge = db.tx(async (q) => {
    const ok = await createPgDuelOpponents(q).canChallenge('p2', 'p1');
    await inFlight;
    return ok;
  }, { isolation: 'READ COMMITTED' });
  await new Promise((r) => setTimeout(r, 100));
  const block = pgBlockPlayer(db, 'p1', 'p2', () => NOON).then(() => { blocked = true; });
  await new Promise((r) => setTimeout(r, 200));
  try { assert.equal(blocked, false, 'the block waits for the challenge in flight'); } finally { finish(); }
  assert.equal(await challenge, true, 'the challenge that held the lock first goes through');
  await block;
  assert.equal(await createPgDuelOpponents(db).canChallenge('p2', 'p1'), false, 'the next challenge sees the block');
}));

const claimed = (db, ...ids) => Promise.all(ids.map((id) => db.query("INSERT INTO players (id, status, created_at) VALUES ($1, 'claimed', now())", [id])));
// A household as the household service builds it: the first player creates it and the rest join by invite.
async function house(db, ...ids) {
  const d = { db, now: () => new Date(MON), newId: randomUUID, newToken: () => randomBytes(16).toString('base64url') };
  const { response: { householdId } } = await createHousehold(d, { playerId: ids[0], name: 'Flat', key: randomUUID() });
  for (const id of ids.slice(1)) {
    const { token } = await createHouseholdInvite(d, { playerId: ids[0], householdId });
    assert.equal((await joinHousehold(d, { playerId: id, token, key: randomUUID() })).response.ok, true);
  }
  return { householdId, leave: (playerId) => leaveHouseholdPg(d, { playerId, householdId, key: randomUUID() }) };
}

test('pg opponents: a claimed, unblocked housemate can be challenged without a friendship (§5)', { skip }, (t) => withDb(t, async ({ db }) => {
  await claimed(db, 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7');
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('anon', 'anonymous', now())");
  const home = await house(db, 'p1', 'p2', 'p4', 'anon', 'p6');
  await house(db, 'p3', 'p5');
  const closed = await house(db, 'p7', 'p1');
  await db.query("INSERT INTO player_blocks (blocker_id, blocked_id, created_at) VALUES ('p4', 'p1', now())");
  const opponents = createPgDuelOpponents(db);
  assert.equal(await opponents.canChallenge('p1', 'p2'), true, 'housemates');
  assert.equal(await opponents.canChallenge('p2', 'p1'), true, 'either way round');
  assert.equal(await opponents.canChallenge('p1', 'p3'), false, 'different households, not friends');
  assert.equal(await opponents.canChallenge('p1', 'p4'), false, 'a block either way');
  assert.equal(await opponents.canChallenge('p1', 'anon'), false, 'an anonymous housemate plays solo (§1)');
  assert.equal(await opponents.canChallenge('p1', 'p7'), true, 'any household the pair shares');
  await db.query('UPDATE households SET closed_at = now() WHERE id = $1', [closed.householdId]);
  assert.equal(await opponents.canChallenge('p1', 'p7'), false, 'a closed household, as the social board reads it');
  await home.leave('p6');
  assert.equal(await opponents.canChallenge('p1', 'p6'), false, 'a housemate who left');
}));

test('pg block takes the players rows lock: a housemates\' challenge in flight finishes first, then sees the block', { skip }, (t) => withDb(t, async ({ db }) => {
  await claimed(db, 'p1', 'p2');
  await house(db, 'p1', 'p2');
  let finish, blocked = false;
  const inFlight = new Promise((r) => { finish = r; });
  const challenge = db.tx(async (q) => {
    const ok = await createPgDuelOpponents(q).canChallenge('p2', 'p1');
    await inFlight;
    return ok;
  }, { isolation: 'READ COMMITTED' });
  await new Promise((r) => setTimeout(r, 100));
  const block = pgBlockPlayer(db, 'p1', 'p2', () => NOON).then(() => { blocked = true; });
  await new Promise((r) => setTimeout(r, 200));
  try { assert.equal(blocked, false, 'the block waits for the challenge in flight, with no friendship row to lock'); } finally { finish(); }
  assert.equal(await challenge, true, 'the challenge that held the lock first goes through');
  await block;
  assert.equal(await createPgDuelOpponents(db).canChallenge('p2', 'p1'), false, 'the next challenge sees the block');
}));
