import { decisionError } from '../../services/api/src/modules/proof/appeals.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { xpFor } from '@rift/rules';
import { canTransition, createMemoryAppealStore, raiseAppeal, queueAppeals, decideAppeal, explainAppeal } from '../../services/api/src/modules/proof/index.ts';
import { assertListForPlayer } from './appeal-list-scenario.mjs';

const mk = () => {
  let t = 1_000_000, seq = 0;
  const store = createMemoryAppealStore();
  return { store, tick: (ms = 100) => (t += ms), deps: { store, now: () => t, id: () => `ap-${++seq}` } };
};
const proof = (over = {}) => ({ proofId: 'pf-1', playerId: 'p1', status: 'rejected', taskType: 'chore', effort: 2, householdId: 'h1', ...over });

test('appeal state machine allows only open -> upheld | overturned', () => {
  assert.equal(canTransition('open', 'upheld'), true);
  assert.equal(canTransition('open', 'overturned'), true);
  for (const from of ['open', 'upheld', 'overturned']) assert.equal(canTransition(from, 'open'), false);
  for (const from of ['upheld', 'overturned']) for (const to of ['upheld', 'overturned']) assert.equal(canTransition(from, to), false);
});

test('raise validates ownership, status, household and enforces idempotency', async () => {
  const { deps } = mk();
  assert.deepEqual(await raiseAppeal(deps, { proof: proof(), playerId: 'p1', idempotencyKey: ' ', route: 'housemate' }), { ok: false, error: 'invalid_key' });
  assert.deepEqual(await raiseAppeal(deps, { proof: proof(), playerId: 'p2', idempotencyKey: 'k1', route: 'housemate' }), { ok: false, error: 'not_owner' });
  assert.deepEqual(await raiseAppeal(deps, { proof: proof({ status: 'approved' }), playerId: 'p1', idempotencyKey: 'k1', route: 'housemate' }), { ok: false, error: 'not_rejected' });
  assert.deepEqual(await raiseAppeal(deps, { proof: proof({ householdId: undefined }), playerId: 'p1', idempotencyKey: 'k1', route: 'housemate' }), { ok: false, error: 'missing_household' });
  const first = await raiseAppeal(deps, { proof: proof(), playerId: 'p1', idempotencyKey: 'k1', route: 'housemate' });
  assert.equal(first.ok && first.created, true);
  assert.deepEqual(await raiseAppeal(deps, { proof: proof(), playerId: 'p1', idempotencyKey: 'k1', route: 'housemate' }), { ok: true, appeal: first.appeal, created: false });
  assert.deepEqual(await raiseAppeal(deps, { proof: proof(), playerId: 'p1', idempotencyKey: 'k2', route: 'housemate' }), { ok: true, appeal: first.appeal, created: false });
  assert.deepEqual(await raiseAppeal(deps, { proof: proof({ proofId: 'pf-2' }), playerId: 'p1', idempotencyKey: 'k1', route: 'council' }), { ok: false, error: 'idempotency_conflict' });
});

test('queue scopes by route, household, excludes appellant, and orders FIFO', async () => {
  const { deps, tick } = mk();
  await raiseAppeal(deps, { proof: proof({ proofId: 'pf-1', playerId: 'p1', householdId: 'h1' }), playerId: 'p1', idempotencyKey: 'k1', route: 'housemate' }); tick();
  await raiseAppeal(deps, { proof: proof({ proofId: 'pf-2', playerId: 'p2', householdId: 'h1' }), playerId: 'p2', idempotencyKey: 'k2', route: 'housemate' }); tick();
  await raiseAppeal(deps, { proof: proof({ proofId: 'pf-3', playerId: 'p3', householdId: 'h2' }), playerId: 'p3', idempotencyKey: 'k3', route: 'housemate' });
  await raiseAppeal(deps, { proof: proof({ proofId: 'pf-4', playerId: 'p1', householdId: undefined }), playerId: 'p1', idempotencyKey: 'k4', route: 'council' });
  assert.deepEqual((await queueAppeals(deps, { route: 'housemate', householdId: 'h1' })).map((a) => a.proofId), ['pf-1', 'pf-2']);
  assert.deepEqual((await queueAppeals(deps, { route: 'housemate', householdId: 'h1', excludePlayerId: 'p1' })).map((a) => a.proofId), ['pf-2']);
  assert.deepEqual((await queueAppeals(deps, { route: 'council' })).map((a) => a.proofId), ['pf-4']);
});

test('overturn awards XP from rules exactly once under races and retries, and explains outcome', async () => {
  const { deps, store } = mk();
  const { appeal: { appealId: id } } = await raiseAppeal(deps, { proof: proof({ taskType: 'coding', effort: 3 }), playerId: 'p1', idempotencyKey: 'k1', route: 'housemate' });
  assert.match((await explainAppeal(deps, id)).summary, /household appeal queue/);
  assert.deepEqual(await decideAppeal(deps, { appealId: id, outcome: 'overturned', deciderId: ' ', deciderKind: 'housemate', reason: 'ok' }), { ok: false, error: 'missing_decider' });
  assert.deepEqual(await decideAppeal(deps, { appealId: id, outcome: 'overturned', deciderId: 'p2', deciderKind: 'housemate', reason: ' ' }), { ok: false, error: 'missing_reason' });
  assert.deepEqual(await decideAppeal(deps, { appealId: id, outcome: 'overturned', deciderId: 'p1', deciderKind: 'housemate', reason: 'I did it' }), { ok: false, error: 'self_decision' });
  assert.deepEqual(await decideAppeal(deps, { appealId: id, outcome: 'overturned', deciderId: 'c1', deciderKind: 'council', reason: 'Clean' }), { ok: false, error: 'route_mismatch' });
  const results = await Promise.all([1, 2, 3, 4, 5].map((i) => decideAppeal(deps, { appealId: id, outcome: 'overturned', deciderId: `hm-${i}`, deciderKind: 'housemate', reason: 'Sink is spotless.' })));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(results.filter((r) => !r.ok && r.error === 'already_decided').length, 4);
  assert.deepEqual(await decideAppeal(deps, { appealId: id, outcome: 'upheld', deciderId: 'hm-9', deciderKind: 'housemate', reason: 'Undo' }), { ok: false, error: 'already_decided' });
  const awards = await store.listAwards();
  assert.equal(awards.length, 1);
  assert.equal(awards[0].xp, xpFor('coding', 3));
  assert.equal((await queueAppeals(deps, { route: 'housemate', householdId: 'h1' })).length, 0);
  assert.match((await explainAppeal(deps, id)).summary, /overturned by a housemate \(\+90 XP\): Sink is spotless\./);
});

test('council uphold awards zero XP and explains reason; unknown appeal returns null/not_found', async () => {
  const { deps, store } = mk();
  const { appeal: { appealId: id } } = await raiseAppeal(deps, { proof: proof({ householdId: undefined }), playerId: 'p1', idempotencyKey: 'k1', route: 'council' });
  assert.match((await explainAppeal(deps, id)).summary, /model council/);
  const dec = await decideAppeal(deps, { appealId: id, outcome: 'upheld', deciderId: 'council-v1', deciderKind: 'council', reason: 'After photo is blurry.' });
  assert.equal(dec.ok && dec.xpAward === null && dec.appeal.xpAwarded === 0, true);
  assert.equal((await store.listAwards()).length, 0);
  assert.match((await explainAppeal(deps, id)).summary, /upheld by the model council: After photo is blurry\./);
  assert.equal(await explainAppeal(deps, 'missing'), null);
  assert.deepEqual(await decideAppeal(deps, { appealId: 'missing', outcome: 'upheld', deciderId: 'c1', deciderKind: 'council', reason: 'x' }), { ok: false, error: 'not_found' });
});

test('decisionError guards the transition, the route and housemate self-decisions for both stores', () => {
  const open = { appealId: 'a1', proofId: 'pr1', playerId: 'p1', idempotencyKey: 'k', route: 'housemate', householdId: 'h1', taskType: 'chore', effort: 1, status: 'open', createdAt: 0, xpAwarded: 0 };
  const by = (deciderKind, deciderId = 'p2', outcome = 'overturned') => ({ outcome, deciderId, deciderKind });
  assert.equal(decisionError(open, by('housemate')), null);
  assert.equal(decisionError(open, by('housemate', 'p2', 'upheld')), null);
  assert.equal(decisionError(open, by('housemate', 'p1')), 'self_decision');
  assert.equal(decisionError(open, by('council')), 'route_mismatch');
  assert.equal(decisionError({ ...open, route: 'council' }, by('council', 'p1')), null);
  assert.equal(decisionError({ ...open, status: 'upheld' }, by('housemate', 'p1')), 'already_decided');
  assert.equal(decisionError(open, by('housemate', 'p2', 'open')), 'already_decided');
});

test('listForPlayer returns only the caller\'s appeals, newest change first', async () => {
  const { deps, store, tick } = mk();
  await assertListForPlayer({ deps, store, tick });
});
