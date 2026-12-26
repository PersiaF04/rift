import test from 'node:test';
import assert from 'node:assert/strict';
import { isoWeek } from '../../services/api/src/modules/social/index.ts';
import { weekKey } from '../../services/realtime/src/leaderboard/leaderboard.ts';
import { createPgProfileStore } from '../../services/api/src/profile/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { freshDb, skip } from './helper.mjs';

const DAY = 86_400_000;
// Saturday 26 Dec 2026, 09:00 UTC: 2026-W52, which ends Monday 28 Dec 00:00 UTC.
const AT = Date.UTC(2026, 11, 26, 9);

test('isoWeek keys a time as the leaderboards do and ends the week at the next Monday 00:00Z', () => {
  assert.deepEqual(isoWeek(AT), { key: '2026-W52', endsAt: Date.UTC(2026, 11, 28) });
  assert.deepEqual(isoWeek(Date.UTC(2027, 0, 1)), { key: '2026-W53', endsAt: Date.UTC(2027, 0, 4) }, 'a Friday 1 Jan in the old year\'s week');
  assert.deepEqual(isoWeek(Date.UTC(2026, 11, 28)), { key: '2026-W53', endsAt: Date.UTC(2027, 0, 4) }, 'Monday 00:00Z starts the next week');
  for (let t = Date.UTC(2024, 0, 1, 5); t < Date.UTC(2028, 0, 1); t += DAY + 3_600_000) {
    const { key, endsAt } = isoWeek(t);
    assert.equal(key, weekKey(new Date(t)), new Date(t).toISOString());
    assert.ok(endsAt > t && endsAt - t <= 7 * DAY && new Date(endsAt).getUTCDay() === 1 && endsAt % DAY === 0);
  }
});

test('postgres: POST /v1/duels challenges an accepted friend and answers the app’s Duel', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'duel-wiring-secret-duel-wiring-00000' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(() => new Promise((r) => server.close(r)));
  const at = (p, init) => fetch(`http://127.0.0.1:${server.address().port}${p}`, init).then(async (r) => ({ status: r.status, body: await r.json() }));
  const player = async (n) => (await at('/v1/auth/anonymous', { method: 'POST', headers: { 'idempotency-key': `duel-anon-${n}` } })).body;
  const [me, ali, stranger] = [await player(1), await player(2), await player(3)];
  const [a, b] = [me.playerId, ali.playerId].sort();
  await db.query("INSERT INTO friendships (player_a, player_b, status, requester_id, idempotency_key, created_at) VALUES ($1, $2, 'accepted', $1, 'fr-1', now())", [a, b]);
  await createPgProfileStore(db).put(ali.playerId, { handle: 'ali', timezone: 'UTC', energyPattern: 'evening' }, AT);
  const grant = (playerId, ms, xp, id) => db.query("INSERT INTO xp_grants (proof_id, player_id, xp, source, granted_at) VALUES ($1, $2, $3, 'verdict', $4)", [id, playerId, xp, new Date(ms)]);
  await grant(me.playerId, Date.UTC(2026, 11, 21, 1), 120, 'pf-1');
  await grant(ali.playerId, Date.UTC(2026, 11, 20, 23), 900, 'pf-2'); // last week: not counted
  await grant(ali.playerId, Date.UTC(2026, 11, 25), 140, 'pf-3');
  const duel = (who, key, body) => at('/v1/duels', { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${who.token}`, ...(key ? { 'idempotency-key': key } : {}) } });

  const first = await duel(me, 'duel-key-1', { opponentId: ali.playerId });
  assert.equal(first.status, 201);
  assert.deepEqual({ ...first.body, duelId: typeof first.body.duelId }, {
    duelId: 'string', opponentId: ali.playerId, opponentName: 'ali', status: 'active', myXp: 120, opponentXp: 140, endsAt: '2026-12-28T00:00:00.000Z',
  });
  assert.deepEqual(await duel(me, 'duel-key-1', { opponentId: ali.playerId }), first, 'a retry replays the duel');
  const again = await duel(ali, 'duel-key-2', { opponentId: me.playerId });
  assert.deepEqual([again.status, again.body.error.code], [409, 'duel_pair_taken'], 'one duel per pair a week, whoever asks');
  for (const [body, status] of [[{ opponentId: stranger.playerId }, 404], [{ opponentId: me.playerId }, 404], [{}, 400]]) {
    assert.equal((await duel(me, `duel-key-${status}-${JSON.stringify(body).length}`, body)).status, status, JSON.stringify(body));
  }
  assert.equal((await at('/v1/duels', { method: 'POST', body: '{}', headers: { 'idempotency-key': 'duel-key-9' } })).status, 401);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM weekly_duels')).rows[0].n, 1);
});
