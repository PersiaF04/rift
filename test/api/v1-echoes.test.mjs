import test from 'node:test';
import assert from 'node:assert/strict';
import { ECHOES } from '@rift/rules';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { echoRoutes } from '../../services/api/src/modules/progression/index.ts';
import { withV1 } from './support/v1.mjs';

const sessions = createSessionSigner('echoes-secret-echoes-secret-echoes-0', () => 0);
const clear = (id, at, riftId) => ({ id, kind: 'rift_clear', at, riftId, taskType: 'chore', effort: 2 });
const histories = {
  fresh: [],
  played: [
    clear('pf1', '2026-12-01T07:15:00.000Z', 'desk-clear'),
    clear('pf2', '2026-12-02T08:00:00.000Z', 'retired-chore'),
    { id: 'tr1', kind: 'rank_trial_pass', at: '2026-12-03T10:00:00.000Z', rank: 'D' },
  ],
};
const names = { 'desk-clear': 'Clear the desk' };
const routes = echoRoutes({ sessions, history: { read: async (id) => histories[id] ?? null }, choreName: async (id) => names[id] });
const get = (call, id) => call('/v1/echoes', { method: 'GET', headers: id ? { authorization: `Bearer ${sessions.issue(id)}` } : {} });

test('a new player sees every Echo locked: name and hint, no moments, no earnedAt', () => withV1(routes, async (call) => {
  const r = await get(call, 'fresh');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, ECHOES.map(({ id, name, hint }) => ({ id, name, hint, moments: [] })));
}));

test('earned Echoes list the moments that earned them, named by chore or trial, earned at the last one', () => withV1(routes, async (call) => {
  const byId = new Map((await get(call, 'played')).body.map((e) => [e.id, e]));
  assert.deepEqual(byId.get('first-seal'), {
    id: 'first-seal', name: 'First Seal', hint: 'Clear your first Rift.', earnedAt: '2026-12-01T07:15:00.000Z',
    moments: [{ id: 'pf1', title: 'Clear the desk', at: '2026-12-01T07:15:00.000Z' }],
  });
  assert.deepEqual(byId.get('trial-victor').moments, [{ id: 'tr1', title: 'Rank D Trial', at: '2026-12-03T10:00:00.000Z' }]);
  assert.equal(byId.get('trial-victor').earnedAt, '2026-12-03T10:00:00.000Z');
  assert.deepEqual([byId.get('dawn-runner').moments, 'earnedAt' in byId.get('dawn-runner')], [[], false]);
}));

test('a clear whose chore left the catalogue is named by its Rift id', () => withV1(
  echoRoutes({ sessions, history: { read: async () => [histories.played[1]] }, choreName: async () => undefined }),
  async (call) => {
    const seal = (await get(call, 'played')).body.find((e) => e.id === 'first-seal');
    assert.deepEqual(seal.moments, [{ id: 'pf2', title: 'retired-chore', at: '2026-12-02T08:00:00.000Z' }]);
  },
));

test('no token gets 401; an unknown player gets 404', () => withV1(routes, async (call) => {
  assert.deepEqual([(await get(call)).status, (await get(call)).body.error.code], [401, 'unauthorized']);
  assert.deepEqual([(await get(call, 'ghost')).status, (await get(call, 'ghost')).body.error.code], [404, 'not_found']);
}));
