import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { bearerPlayer } from '../../services/api/src/http/auth.ts';
import { statusRoutes } from '../../services/api/src/modules/progression/index.ts';
import { withV1 } from './support/v1.mjs';

const sessions = createSessionSigner('status-secret-status-secret-status-0', () => 0);
const stats = { discipline: 3, focus: 1, order: 2, knowledge: 0, vitality: 4 };
const players = {
  fresh: { rank: 'E', totalXp: 0, stats, openTrial: false },
  ready: { rank: 'E', totalXp: 620, stats, openTrial: false },
  cooling: { rank: 'E', totalXp: 620, stats, openTrial: false, cooldownUntil: 2_000 },
  capped: { rank: 'S', totalXp: 30_000, stats, openTrial: false },
};
const routes = statusRoutes({ sessions, now: () => 1_000, progress: { read: async (id) => players[id] ?? null } });
const get = (call, id) => call('/v1/player/status', { method: 'GET', headers: id ? { authorization: `Bearer ${sessions.issue(id)}` } : {} });

test('status returns the caller\'s rank, XP and next-rank gap from the shared rules', () => withV1(routes, async (call) => {
  const r = await get(call, 'fresh');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { rank: 'E', xp: 0, xpToNextRank: 500, stats, trialEligible: false, openTrial: false });
  const s = await get(call, 'capped');
  assert.deepEqual([s.body.rank, s.body.xpToNextRank, s.body.trialEligible], ['S', 0, false]);
}));

test('trial eligibility follows threshold and cooldown, never the client', () => withV1(routes, async (call) => {
  assert.deepEqual([(await get(call, 'ready')).body.trialEligible, (await get(call, 'ready')).body.xpToNextRank], [true, 0]);
  assert.equal((await get(call, 'cooling')).body.trialEligible, false);
}));

test('no, forged or foreign tokens get 401; an unknown player gets 404', () => withV1(routes, async (call) => {
  assert.deepEqual([(await get(call)).status, (await get(call)).body.error.code], [401, 'unauthorized']);
  const other = createSessionSigner('o'.repeat(32), () => 0).issue('fresh');
  assert.equal((await call('/v1/player/status', { method: 'GET', headers: { authorization: `Bearer ${other}` } })).status, 401);
  assert.equal((await call('/v1/player/status', { method: 'GET', headers: { authorization: 'Basic abc' } })).status, 401);
  assert.deepEqual([(await get(call, 'ghost')).status, (await get(call, 'ghost')).body.error.code], [404, 'not_found']);
}));

test('bearerPlayer reads only a single well-formed Bearer token', () => {
  const tok = sessions.issue('p1');
  assert.equal(bearerPlayer(sessions, { authorization: `Bearer ${tok}` }), 'p1');
  for (const authorization of [undefined, '', `bearer ${tok}`, `Bearer ${tok} extra`, `Bearer  ${tok}`]) {
    assert.throws(() => bearerPlayer(sessions, { authorization }), (e) => e.status === 401 && e.code === 'unauthorized');
  }
});
