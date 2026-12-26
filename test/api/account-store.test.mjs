import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLAIM_ISOLATION, createAnonymousPlayer, createMemoryAccountStore,
} from '../../services/api/src/accounts/index.ts';

// READ COMMITTED: one INSERT of a fresh id reads nothing first, and it must join POST /v1/auth/anonymous's keyed
// transaction (inIdempotentTx refuses a stricter level there). Claims, which read then write, stay SERIALIZABLE.
test('createAnonymousPlayer starts anonymous with zero progress under READ COMMITTED', async () => {
  const store = createMemoryAccountStore();
  let t = 1000;
  const p = await createAnonymousPlayer({ store, now: () => ++t, newId: () => 'anon-1' });
  assert.equal(store.lastIsolation, 'READ COMMITTED');
  assert.deepEqual(p, {
    id: 'anon-1', status: 'anonymous', accountKey: null, mergedInto: null,
    xp: 0, proofIds: [], householdId: null, createdAt: 1001, claimedAt: null,
  });
});

test('memory account store enforces unique accountKey and rolls back failed transactions', async () => {
  const store = createMemoryAccountStore();
  const deps = { store, now: () => 100, newId: () => 'p1' };
  const p1 = await createAnonymousPlayer(deps);
  const p2 = await createAnonymousPlayer({ ...deps, newId: () => 'p2' });
  await store.tx(async (tx) => {
    await tx.savePlayer({ ...p1, status: 'claimed', accountKey: 'apple:u1' });
  }, { isolation: CLAIM_ISOLATION });
  await assert.rejects(store.tx(async (tx) => {
    await tx.savePlayer({ ...p2, xp: 99 });
    await tx.savePlayer({ ...p2, status: 'claimed', accountKey: 'apple:u1' });
  }, { isolation: CLAIM_ISOLATION }), /unique violation: account_key/);
  const reloaded = await store.tx((tx) => tx.getPlayer('p2'), { isolation: CLAIM_ISOLATION });
  assert.equal(reloaded.xp, 0);
  assert.equal(reloaded.status, 'anonymous');
});
