import assert from 'node:assert/strict';
import { appealUpdatedAt, decideAppeal, raiseAppeal } from '../../services/api/src/modules/proof/index.ts';

const proof = (proofId, playerId, householdId) => ({ proofId, playerId, status: 'rejected', taskType: 'chore', effort: 2, householdId });

/** One scenario for every AppealStore: a player sees only their appeals, newest change first, ties by id. */
export async function assertListForPlayer({ deps, store, tick }) {
  const raise = (proofId, playerId, route, householdId = 'h1') =>
    raiseAppeal(deps, { proof: proof(proofId, playerId, householdId), playerId, idempotencyKey: `k-${proofId}`, route });
  const first = (await raise('pf-1', 'p1', 'housemate')).appeal;
  await raise('pf-2', 'p2', 'housemate');
  tick();
  await raise('pf-3', 'p1', 'council', undefined);
  await raise('pf-4', 'p1', 'council', undefined);
  tick();
  await decideAppeal(deps, { appealId: first.appealId, outcome: 'overturned', deciderId: 'p2', deciderKind: 'housemate', reason: 'Clean sink' });

  const mine = await store.listForPlayer('p1');
  // pf-1 was raised first but decided last, so its decision puts it on top; pf-3 and pf-4 share a time and sort by id.
  assert.deepEqual(mine.map((a) => a.proofId), ['pf-1', 'pf-3', 'pf-4']);
  assert.ok(mine.every((a) => a.playerId === 'p1'));
  assert.equal(mine[0].status, 'overturned');
  assert.equal(mine[0].xpAwarded > 0, true);
  assert.equal(appealUpdatedAt(mine[0]), mine[0].decidedAt);
  assert.equal(appealUpdatedAt(mine[1]), mine[1].createdAt);
  assert.deepEqual(mine[1], await store.get(mine[1].appealId));
  assert.deepEqual((await store.listForPlayer('p2')).map((a) => a.proofId), ['pf-2']);
  assert.deepEqual(await store.listForPlayer('nobody'), []);

  // The list hands out copies: editing one never changes the stored appeal.
  mine[1].status = 'upheld';
  assert.equal((await store.get(mine[1].appealId)).status, 'open');
}
