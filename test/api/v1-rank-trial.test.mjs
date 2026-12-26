import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { createMemoryTrialStore, trialRoutes } from '../../services/api/src/modules/progression/index.ts';
import { withV1 } from './support/v1.mjs';

const NOW = 1_000_000;
const sessions = createSessionSigner('trial-secret-trial-secret-trial-0', () => 0);
const stats = { discipline: 0, focus: 0, order: 0, knowledge: 0, vitality: 0 };
const players = {
  fresh: { rank: 'E', totalXp: 100, stats, openTrial: false },
  ready: { rank: 'E', totalXp: 620, stats, openTrial: false },
  cooling: { rank: 'E', totalXp: 620, stats, openTrial: false, cooldownUntil: NOW + 1 },
};
function routes() {
  const store = createMemoryTrialStore(Object.fromEntries(Object.entries(players).map(([id, p]) => [id, { rank: p.rank, totalXp: p.totalXp }])));
  return trialRoutes({ trials: { store, now: () => NOW, newId: () => 'trial-1' }, progress: { read: async (id) => players[id] ?? null }, sessions, now: () => NOW });
}
const auth = (id) => ({ authorization: `Bearer ${sessions.issue(id)}` });
const get = (call, id) => call('/v1/player/rank-trial', { method: 'GET', headers: auth(id) });
const start = (call, id, key) => call('/v1/player/rank-trial', { headers: { ...auth(id), ...(key ? { 'idempotency-key': key } : {}) } });
const dTasks = (status) => [{ id: 't1', taskType: 'chore', effort: 2, status }, { id: 't2', taskType: 'study', effort: 2, status }];

test('GET is null below the threshold and the next trial once eligible', () => withV1(routes(), async (call) => {
  assert.deepEqual(await get(call, 'fresh'), { status: 200, body: null });
  assert.deepEqual((await get(call, 'ready')).body, { id: 'eligible-D', fromRank: 'E', targetRank: 'D', status: 'eligible', tasks: dTasks('pending') });
  assert.equal((await get(call, 'ghost')).status, 404);
  assert.equal((await call('/v1/player/rank-trial', { method: 'GET' })).status, 401);
}));

test('POST opens the trial once per key; GET then shows it and a new key gets 409', () => withV1(routes(), async (call) => {
  assert.equal((await start(call, 'ready')).status, 400);
  const opened = await start(call, 'ready', 'trial-key-1');
  const open = { id: 'trial-1', fromRank: 'E', targetRank: 'D', status: 'open', expiresAt: new Date(NOW + 7 * 86_400_000).toISOString(), tasks: dTasks('pending') };
  assert.deepEqual(opened, { status: 200, body: open });
  assert.deepEqual(await start(call, 'ready', 'trial-key-1'), opened);
  assert.deepEqual((await get(call, 'ready')).body, open);
  const again = await start(call, 'ready', 'trial-key-2');
  assert.deepEqual([again.status, again.body.error.code], [409, 'open_trial']);
}));

test('POST refuses below the threshold and during the expiry cooldown, which only the progress reader knows', () => withV1(routes(), async (call) => {
  for (const [id, code] of [['fresh', 'below_threshold'], ['cooling', 'cooldown']]) {
    const r = await start(call, id, `key-${id}`);
    assert.deepEqual([r.status, r.body.error.code], [409, code]);
  }
  assert.deepEqual(await get(call, 'cooling'), { status: 200, body: null });
}));
