import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { socialRoutes } from '../../services/api/src/modules/social/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('social-secret-social-secret-0000000', () => 0);
const PATH = '/v1/social';
const NOW = Date.parse('2026-12-02T15:00:00.000Z');
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });
const me = { id: 'p1', handle: 'mira', name: 'mira', rank: 'C', weeklyXp: 40, clears: 1, lastAwardAt: NOW - 1000 };

test('GET answers the caller’s SocialBoard, 404 for an unknown player and 401 without a token', () => {
  const asked = [];
  const reader = { async read(p, at) { asked.push([p, at]); return p === 'p1' ? { me, friends: [], housemates: [] } : null; } };
  return withV1(socialRoutes({ reader, sessions, now: () => NOW }), async (call) => {
    assert.deepEqual(await call(PATH, { method: 'GET', headers: auth('p1') }), {
      status: 200,
      body: {
        inviteHandle: '@mira', friends: [], duels: [], resetsAt: '2026-12-07T00:00:00.000Z',
        householdBoard: [{ id: 'p1', name: 'mira', rank: 'C', xp: 40, me: true }],
        friendsBoard: [{ id: 'p1', name: 'mira', rank: 'C', xp: 40, me: true }],
      },
    });
    assert.equal((await call(PATH, { method: 'GET', headers: auth('ghost') })).status, 404);
    assert.equal((await call(PATH, { method: 'GET' })).status, 401);
    assert.deepEqual(asked, [['p1', NOW], ['ghost', NOW]]);
  });
});

test('postgres: createV1 mounts GET /v1/social; a fresh player sees only themselves', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'social-wiring-secret-social-wiring-0' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const player = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'social-anon-1' } }).then((r) => r.json());
  const res = await fetch(url(PATH), { headers: { authorization: `Bearer ${player.token}` } });
  assert.equal(res.status, 200);
  const board = await res.json();
  assert.deepEqual([board.inviteHandle, board.friends, board.duels], ['', [], []]);
  assert.deepEqual(board.friendsBoard, [{ id: player.playerId, name: '', rank: 'E', xp: 0, me: true }]);
  assert.deepEqual(board.householdBoard, [], 'no household yet: the app shows its empty state with the invite handle');
  assert.match(board.resetsAt, /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/);
});
