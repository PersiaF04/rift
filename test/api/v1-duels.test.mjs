import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createHousehold, createHouseholdInvite, joinHousehold } from '../../services/api/src/modules/households/index.ts';
import { isoWeekKey } from '../../services/api/src/modules/social/index.ts';
import { weekKey } from '../../services/realtime/src/leaderboard/leaderboard.ts';
import { createPgProfileStore } from '../../services/api/src/profile/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { freshDb, skip } from './helper.mjs';

const DAY = 86_400_000;
// Saturday 26 Dec 2026, 09:00 UTC: 2026-W52, which ends Monday 28 Dec 00:00 UTC.
const AT = Date.UTC(2026, 11, 26, 9);

test('isoWeekKey keys a time as the leaderboards do', () => {
  assert.equal(isoWeekKey(AT), '2026-W52');
  assert.equal(isoWeekKey(Date.UTC(2027, 0, 1)), '2026-W53', 'a Friday 1 Jan in the old year\'s week');
  assert.equal(isoWeekKey(Date.UTC(2026, 11, 28)), '2026-W53', 'Monday 00:00Z starts the next week');
  for (let t = Date.UTC(2024, 0, 1, 5); t < Date.UTC(2028, 0, 1); t += DAY + 3_600_000) {
    assert.equal(isoWeekKey(t), weekKey(new Date(t)), new Date(t).toISOString());
  }
});

test('postgres: POST /v1/duels challenges a friend to a pending duel that shows no XP', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'duel-wiring-secret-duel-wiring-00000' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(() => new Promise((r) => server.close(r)));
  const at = (p, init) => fetch(`http://127.0.0.1:${server.address().port}${p}`, init).then(async (r) => ({ status: r.status, body: await r.json() }));
  const player = async (n) => (await at('/v1/auth/anonymous', { method: 'POST', headers: { 'idempotency-key': `duel-anon-${n}` } })).body;
  const [me, ali, stranger, bo, cy, anon, gone, leaving] = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(player));
  // §1: only claimed, non-deleting accounts duel; `anon` stays anonymous, `gone` merged away, `leaving` is deleting.
  await db.query("UPDATE players SET status = 'claimed' WHERE id = ANY($1)", [[me, ali, stranger, bo, cy, leaving].map((p) => p.playerId)]);
  await db.query("UPDATE players SET status = 'merged' WHERE id = $1", [gone.playerId]);
  await db.query("INSERT INTO account_deletions (player_id, idempotency_key, status, requested_at, hard_delete_at) VALUES ($1, 'del-1', 'pending', now(), now() + interval '30 days')", [leaving.playerId]);
  const befriend = (x, y, k) => {
    const [a, b] = [x.playerId, y.playerId].sort();
    return db.query("INSERT INTO friendships (player_a, player_b, status, requester_id, idempotency_key, created_at) VALUES ($1, $2, 'accepted', $1, $3, now())", [a, b, k]);
  };
  await befriend(me, ali, 'fr-1');
  await befriend(me, bo, 'fr-2');
  await befriend(me, cy, 'fr-3');
  await befriend(me, anon, 'fr-4');
  await befriend(me, gone, 'fr-5');
  await befriend(me, leaving, 'fr-6');
  await befriend(ali, cy, 'fr-7');
  await db.query('INSERT INTO player_blocks (blocker_id, blocked_id, created_at) VALUES ($1, $2, now())', [bo.playerId, me.playerId]);
  await createPgProfileStore(db).put(ali.playerId, { handle: 'ali', timezone: 'UTC', energyPattern: 'evening' }, AT);
  await db.query("INSERT INTO xp_grants (proof_id, player_id, xp, source, granted_at) VALUES ('pf-1', $1, 140, 'verdict', $2)", [ali.playerId, new Date(AT - DAY)]);
  const duel = (who, key, body) => at('/v1/duels', { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${who.token}`, ...(key ? { 'idempotency-key': key } : {}) } });

  const first = await duel(me, 'duel-key-1', { opponentId: ali.playerId });
  assert.equal(first.status, 201);
  assert.deepEqual({ ...first.body, duelId: typeof first.body.duelId }, {
    duelId: 'string', opponentId: ali.playerId, opponentName: 'ali', status: 'pending', myXp: 0, opponentXp: 0, endsAt: '2026-12-28T00:00:00.000Z',
  }, 'pending until ali accepts, so even ali\'s 140 XP this week is not shown');
  assert.deepEqual(await duel(me, 'duel-key-1', { opponentId: ali.playerId }), first, 'a retry replays the duel');
  const again = await duel(ali, 'duel-key-2', { opponentId: me.playerId });
  assert.deepEqual([again.status, again.body.error.code], [409, 'duel_pair_taken'], 'one duel per pair a week, whoever asks');
  const refused = [[{ opponentId: stranger.playerId }, 404], [{ opponentId: bo.playerId }, 404], [{ opponentId: anon.playerId }, 404], [{ opponentId: gone.playerId }, 404], [{ opponentId: leaving.playerId }, 404], [{ opponentId: me.playerId }, 404], [{}, 400]];
  for (const [i, [body, status]] of refused.entries()) {
    assert.equal((await duel(me, `duel-key-refused-${i}`, body)).status, status, JSON.stringify(body));
  }
  assert.equal((await at('/v1/duels', { method: 'POST', body: '{}', headers: { 'idempotency-key': 'duel-key-9' } })).status, 401);
  const { rows } = await db.query('SELECT status, week_key FROM weekly_duels');
  assert.deepEqual(rows, [{ status: 'pending', week_key: '2026-W52' }], 'no duel for a stranger, a blocked pair or an ineligible account');
  const accept = await at(`/v1/duels/${first.body.duelId}/accept`, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${ali.token}`, 'idempotency-key': 'duel-accept-1' } });
  assert.deepEqual([accept.status, accept.body.status], [200, 'active'], 'ali answers the challenge through the action route');
  assert.equal((await duel(me, 'duel-key-3', { opponentId: ali.playerId })).status, 409, 'still one open duel while it is active');
  const toCy = await duel(me, 'duel-key-4', { opponentId: cy.playerId });
  const cancel = await at(`/v1/duels/${toCy.body.duelId}/cancel`, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${me.token}`, 'idempotency-key': 'duel-cancel-1' } });
  assert.equal(cancel.body.status, 'cancelled');
  assert.equal((await duel(cy, 'duel-key-5', { opponentId: me.playerId })).status, 201, 'a cancelled challenge frees the pair (§5)');
  assert.equal((await duel(ali, 'duel-key-4', { opponentId: cy.playerId })).status, 201, 'the same key from another caller is a new duel');

  // A block holding the pair's friendship row FOR UPDATE wins: the route waits on its FOR SHARE, then sees the block.
  const dee = await player(9);
  await db.query("UPDATE players SET status = 'claimed' WHERE id = $1", [dee.playerId]);
  await befriend(me, dee, 'fr-8');
  let locked, release;
  const isLocked = new Promise((r) => { locked = r; }), gate = new Promise((r) => { release = r; });
  const blocker = db.tx(async (tx) => {
    await tx.query('SELECT 1 FROM friendships WHERE player_a = $1 AND player_b = $2 FOR UPDATE', [me.playerId, dee.playerId].sort());
    await tx.query('INSERT INTO player_blocks (blocker_id, blocked_id, created_at) VALUES ($1, $2, now())', [dee.playerId, me.playerId]);
    locked(); await gate;
  });
  await isLocked;
  const racing = duel(me, 'duel-key-race', { opponentId: dee.playerId });
  await new Promise((r) => setTimeout(r, 300)).then(release);
  await blocker;
  assert.equal((await racing).status, 404);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM weekly_duels WHERE $1 IN (challenger_id, opponent_id)', [dee.playerId])).rows[0].n, 0);
});

test('postgres: POST /v1/duels challenges a housemate who joined by invite, with no friendship (§5)', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'duel-wiring-secret-duel-wiring-00000' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(() => new Promise((r) => server.close(r)));
  const at = (p, init) => fetch(`http://127.0.0.1:${server.address().port}${p}`, init).then(async (r) => ({ status: r.status, body: await r.json() }));
  const [lead, mate] = await Promise.all([1, 2].map(async (n) => (await at('/v1/auth/anonymous', { method: 'POST', headers: { 'idempotency-key': `mate-anon-${n}` } })).body));
  await db.query("UPDATE players SET status = 'claimed' WHERE id = ANY($1)", [[lead.playerId, mate.playerId]]);
  const d = { db, now: () => new Date(AT), newId: randomUUID, newToken: () => randomBytes(16).toString('base64url') };
  const { response: { householdId } } = await createHousehold(d, { playerId: lead.playerId, name: 'Flat', key: randomUUID() });
  const { token } = await createHouseholdInvite(d, { playerId: lead.playerId, householdId });
  assert.equal((await joinHousehold(d, { playerId: mate.playerId, token, key: randomUUID() })).response.ok, true);
  const res = await at('/v1/duels', { method: 'POST', body: JSON.stringify({ opponentId: mate.playerId }), headers: { authorization: `Bearer ${lead.token}`, 'idempotency-key': 'mate-duel-1' } });
  assert.deepEqual([res.status, res.body.status, res.body.opponentId], [201, 'pending', mate.playerId]);
});
