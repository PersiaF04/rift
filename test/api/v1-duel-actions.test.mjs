import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { freshDb, skip } from './helper.mjs';

// Saturday 26 Dec 2026, 09:00 UTC, in 2026-W52, which ends Monday 28 Dec 00:00 UTC.
const AT = Date.UTC(2026, 11, 26, 9);
const ENDS = Date.UTC(2026, 11, 28);

test('postgres: POST /v1/duels/:id/:action accepts, declines and forfeits for participants only', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'duel-action-secret-duel-action-0000' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(() => new Promise((r) => server.close(r)));
  const at = (p, init) => fetch(`http://127.0.0.1:${server.address().port}${p}`, init).then(async (r) => ({ status: r.status, body: await r.json() }));
  const player = async (n) => (await at('/v1/auth/anonymous', { method: 'POST', headers: { 'idempotency-key': `act-anon-${n}` } })).body;
  const [me, ali, eve] = [await player(1), await player(2), await player(3)];
  const duel = (id, opponent) => db.query(`INSERT INTO weekly_duels (id, week_key, challenger_id, opponent_id, ends_at, status, idempotency_key, created_at)
    VALUES ($1, '2026-W52', $2, $3, $4, 'pending', $1, $5)`, [id, me.playerId, opponent.playerId, new Date(ENDS), new Date(AT - 3_600_000)]);
  await duel('d1', ali);
  await duel('d2', eve);
  let n = 0;
  const act = (who, path) => at(`/v1/duels/${path}`, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${who.token}`, 'idempotency-key': `duel-act-${++n}` } });
  const code = (r) => [r.status, r.body.error?.code ?? r.body.status];

  assert.deepEqual(code(await act(me, 'd1/accept')), [409, 'wrong_party'], 'the challenger cannot accept their own challenge');
  assert.deepEqual(code(await act(eve, 'd1/accept')), [404, 'not_found'], 'an outsider gets the same 404 as a missing duel');
  assert.deepEqual(code(await act(ali, 'nope/accept')), [404, 'not_found']);
  assert.deepEqual(code(await act(ali, 'd1/expire')), [404, 'not_found'], 'expiry is the server\'s sweep, not a client call');
  assert.deepEqual(code(await act(ali, 'd1/accept')), [200, 'active']);
  assert.deepEqual(code(await act(ali, 'd1/decline')), [409, 'not_pending']);
  assert.deepEqual(code(await act(me, 'd1/forfeit')), [200, 'forfeited']);
  assert.deepEqual(code(await act(eve, 'd2/decline')), [200, 'declined']);
  assert.equal((await at('/v1/duels/d2/cancel', { method: 'POST', body: '{}', headers: { 'idempotency-key': 'duel-act-x' } })).status, 401);
  const { rows } = await db.query('SELECT id, status, winner_id FROM weekly_duels ORDER BY id');
  assert.deepEqual(rows, [{ id: 'd1', status: 'forfeited', winner_id: ali.playerId }, { id: 'd2', status: 'declined', winner_id: null }]);
});
