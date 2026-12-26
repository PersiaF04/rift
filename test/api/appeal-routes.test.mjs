import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { appealRoutes, createMemoryAppealStore } from '../../services/api/src/modules/proof/index.ts';
import { withV1 } from './support/v1.mjs';

const sessions = createSessionSigner('test-secret-test-secret-test-secret-0', () => 0);
const auth = (id, key = 'key-00000001') => ({ authorization: `Bearer ${sessions.issue(id)}`, 'idempotency-key': key });
const proofs = {
  '00000000-0000-4000-8000-000000000001': { proofId: '00000000-0000-4000-8000-000000000001', playerId: 'p1', status: 'rejected', taskType: 'chore', effort: 2, householdId: 'h1' },
  '00000000-0000-4000-8000-000000000002': { proofId: '00000000-0000-4000-8000-000000000002', playerId: 'p1', status: 'rejected', taskType: 'chore', effort: 2 },
  '00000000-0000-4000-8000-000000000003': { proofId: '00000000-0000-4000-8000-000000000003', playerId: 'p1', status: 'approved', taskType: 'chore', effort: 2, householdId: 'h1' },
};
function setup() {
  let n = 0;
  const store = createMemoryAppealStore();
  const appeals = { store, now: () => 1000, id: () => `ap-${++n}` };
  return { store, routes: appealRoutes({ appeals, sessions, proofs: { find: async (id) => proofs[id] ?? null } }) };
}
const post = (call, body, headers) => call('/v1/appeals', { body: JSON.stringify(body), headers });
const code = (r) => r.body.error.code;

test('raise: 201 then 200 replay, server-chosen route, one row', () => withV1(setup().routes, async (call) => {
  const a = await post(call, { proofId: '00000000-0000-4000-8000-000000000001', reason: 'it was clean' }, auth('p1'));
  assert.equal(a.status, 201);
  assert.deepEqual([a.body.status, a.body.route], ['open', 'housemate']);
  const b = await post(call, { proofId: '00000000-0000-4000-8000-000000000001' }, auth('p1'));
  assert.deepEqual([b.status, b.body.appealId], [200, a.body.appealId]);
  assert.equal((await post(call, { proofId: '00000000-0000-4000-8000-000000000001' }, auth('p1', 'key-00000002'))).body.appealId, a.body.appealId);
  const c = await post(call, { proofId: '00000000-0000-4000-8000-000000000002' }, auth('p1', 'key-00000003'));
  assert.deepEqual([c.status, c.body.route], [201, 'council']);
}));

test('raise: same key with another proof is 409; another player never sees the first reply', () => withV1(setup().routes, async (call) => {
  await post(call, { proofId: '00000000-0000-4000-8000-000000000001' }, auth('p1'));
  const r = await post(call, { proofId: '00000000-0000-4000-8000-000000000002' }, auth('p1'));
  assert.deepEqual([r.status, code(r)], [409, 'idempotency_conflict']);
  const other = await post(call, { proofId: '00000000-0000-4000-8000-000000000001' }, auth('p2'));
  assert.deepEqual([other.status, code(other)], [403, 'not_owner']);
}));

test('raise: auth, body, key and state errors', () => withV1(setup().routes, async (call) => {
  assert.equal((await post(call, { proofId: '00000000-0000-4000-8000-000000000001' }, { 'idempotency-key': 'key-00000001' })).status, 401);
  assert.equal((await post(call, { proofId: '00000000-0000-4000-8000-000000000001' }, { authorization: `Bearer ${sessions.issue('p1')}x`, 'idempotency-key': 'key-00000001' })).status, 401);
  assert.equal((await post(call, { proofId: '00000000-0000-4000-8000-000000000001', route: 'council' }, auth('p1'))).status, 400);
  assert.equal((await post(call, { proofId: '00000000-0000-4000-8000-000000000001' }, { authorization: auth('p1').authorization })).status, 400);
  assert.equal((await post(call, { proofId: '00000000-0000-4000-8000-000000000009' }, auth('p1'))).status, 404);
  assert.deepEqual([(await post(call, { proofId: '00000000-0000-4000-8000-000000000003' }, auth('p1'))).status], [409]);
}));

test('explain: appellant reads the summary; others and unknown ids get 404', () => withV1(setup().routes, async (call) => {
  const { body } = await post(call, { proofId: '00000000-0000-4000-8000-000000000001' }, auth('p1'));
  const get = (id, who) => call(`/v1/appeals/${id}`, { method: 'GET', headers: who ? auth(who) : {} });
  const mine = await get(body.appealId, 'p1');
  assert.deepEqual([mine.status, mine.body.summary], [200, 'Waiting in the household appeal queue.']);
  assert.equal((await get(body.appealId, 'p2')).status, 404);
  assert.equal((await get('nope', 'p1')).status, 404);
  assert.equal((await get(body.appealId)).status, 401);
}));

test('raise by proof path (the app’s appeal call): same reply and replay as the body route; bad ids are 404', () => withV1(setup().routes, async (call) => {
  const viaPath = (id, headers) => call(`/v1/proofs/${id}/appeal`, { headers });
  const a = await viaPath('00000000-0000-4000-8000-000000000001', auth('p1'));
  assert.deepEqual([a.status, a.body.proofId, a.body.route], [201, '00000000-0000-4000-8000-000000000001', 'housemate']);
  const replay = await post(call, { proofId: '00000000-0000-4000-8000-000000000001' }, auth('p1'));
  assert.deepEqual([replay.status, replay.body.appealId], [200, a.body.appealId], 'one appeal whichever route raised it');
  assert.equal((await viaPath('00000000-0000-4000-8000-000000000001', { 'idempotency-key': 'key-00000001' })).status, 401);
  assert.equal((await viaPath('00000000-0000-4000-8000-000000000002', { authorization: auth('p1').authorization })).status, 400);
  assert.equal((await viaPath('not-a-proof-id', auth('p1', 'key-00000004'))).status, 404);
  assert.deepEqual(code(await viaPath('00000000-0000-4000-8000-000000000001', auth('p2'))), 'not_owner');
}));
