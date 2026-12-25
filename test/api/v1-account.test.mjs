import test from 'node:test';
import assert from 'node:assert/strict';
import { accountRoutes, createMemoryAccountStore, createSessionSigner } from '../../services/api/src/accounts/index.ts';
import { accountSession } from '../../services/api/src/accounts/routes.ts';
import { withV1 } from './support/v1.mjs';

const sessions = createSessionSigner('a'.repeat(32), () => 1_000);
const player = (id, over = {}) => ({ id, status: 'anonymous', accountKey: null, mergedInto: null, xp: 0, proofIds: [], householdId: null, createdAt: 0, claimedAt: null, ...over });

async function setup() {
  const store = createMemoryAccountStore();
  await store.tx(async (tx) => {
    await tx.savePlayer(player('anon'));
    await tx.savePlayer(player('owner', { status: 'claimed', accountKey: 'k1', claimedAt: 5 }));
    await tx.savePlayer(player('joined', { status: 'merged', mergedInto: 'owner' }));
  }, { isolation: 'SERIALIZABLE' });
  return accountRoutes({ accounts: { store, now: () => 1_000 }, sessions });
}
const get = (call, id) => call('/v1/account', { method: 'GET', headers: id ? { authorization: `Bearer ${sessions.issue(id)}` } : {} });

test('accountSession maps anonymous, claimed and merged players to the app\'s AccountSession', () => {
  assert.deepEqual(accountSession(player('a')), { playerId: 'a', anonymous: true });
  assert.deepEqual(accountSession(player('c', { status: 'claimed' })), { playerId: 'c', anonymous: false });
  assert.deepEqual(accountSession(player('m', { status: 'merged', mergedInto: 'c' })), { playerId: 'c', anonymous: false, claimedFromAnonymousId: 'm' });
});

test('GET /v1/account returns the caller\'s session; a merged player answers as its account', async () => withV1(await setup(), async (call) => {
  assert.deepEqual(await get(call, 'anon'), { status: 200, body: { playerId: 'anon', anonymous: true } });
  assert.deepEqual((await get(call, 'owner')).body, { playerId: 'owner', anonymous: false });
  assert.deepEqual((await get(call, 'joined')).body, { playerId: 'owner', anonymous: false, claimedFromAnonymousId: 'joined' });
}));

test('GET /v1/account: no token is 401, an unknown player is 404', async () => withV1(await setup(), async (call) => {
  assert.deepEqual([(await get(call)).status, (await get(call)).body.error.code], [401, 'unauthorized']);
  assert.deepEqual([(await get(call, 'ghost')).status, (await get(call, 'ghost')).body.error.code], [404, 'not_found']);
}));
