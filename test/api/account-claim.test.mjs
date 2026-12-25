import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeHousehold } from '../../services/api/src/accounts/claim.ts';
import {
  CLAIM_ISOLATION, ClaimError, createAnonymousPlayer, claimAccount, createMemoryAccountStore,
} from '../../services/api/src/accounts/index.ts';

const mk = (opts) => {
  let n = 0;
  let t = 1_000_000;
  const store = createMemoryAccountStore(opts);
  const deps = { store, now: () => ++t, newId: () => `p${++n}` };
  const seed = (id, patch) => store.tx(async (tx) => {
    await tx.savePlayer({ ...(await tx.getPlayer(id)), ...patch });
  }, { isolation: CLAIM_ISOLATION });
  const load = (id) => store.tx((tx) => tx.getPlayer(id), { isolation: CLAIM_ISOLATION });
  return { store, deps, seed, load };
};

test('fresh claim carries over XP, proofs and household under SERIALIZABLE', async () => {
  const { store, deps, seed, load } = mk();
  const anon = await createAnonymousPlayer(deps);
  await seed(anon.id, { xp: 120, proofIds: ['pr1'], householdId: 'h1' });
  const r = await claimAccount(deps, { anonPlayerId: anon.id, accountKey: 'passkey:c1', idempotencyKey: 'k1' });
  assert.equal(store.lastIsolation, 'SERIALIZABLE');
  assert.equal(r.mode, 'claimed');
  assert.equal(r.targetPlayerId, anon.id);
  const p = await load(anon.id);
  assert.deepEqual({ status: p.status, accountKey: p.accountKey, xp: p.xp, proofIds: p.proofIds, householdId: p.householdId },
    { status: 'claimed', accountKey: 'passkey:c1', xp: 120, proofIds: ['pr1'], householdId: 'h1' });
});

test('claim twice: idempotent on same key, no-op on new key, rejects conflict or other account', async () => {
  const { deps, seed, load } = mk();
  const anon = await createAnonymousPlayer(deps);
  await seed(anon.id, { xp: 50, proofIds: ['pr1'] });
  const first = await claimAccount(deps, { anonPlayerId: anon.id, accountKey: 'apple:u1', idempotencyKey: 'k1' });
  assert.deepEqual(await claimAccount(deps, { anonPlayerId: anon.id, accountKey: 'apple:u1', idempotencyKey: 'k1' }), first);
  const retryNewKey = await claimAccount(deps, { anonPlayerId: anon.id, accountKey: 'apple:u1', idempotencyKey: 'k2' });
  assert.equal(retryNewKey.targetPlayerId, anon.id);
  assert.equal((await load(anon.id)).xp, 50);
  await assert.rejects(
    claimAccount(deps, { anonPlayerId: anon.id, accountKey: 'google:other', idempotencyKey: 'k1' }),
    (e) => e instanceof ClaimError && e.code === 'idempotency_conflict',
  );
  await assert.rejects(
    claimAccount(deps, { anonPlayerId: anon.id, accountKey: 'google:other', idempotencyKey: 'k3' }),
    (e) => e instanceof ClaimError && e.code === 'already_claimed',
  );
});

test('claim after reinstall merges new anonymous progress into the existing account', async () => {
  const { deps, seed, load } = mk();
  const orig = await createAnonymousPlayer(deps);
  await seed(orig.id, { xp: 200, proofIds: ['pr1'], householdId: 'h1' });
  await claimAccount(deps, { anonPlayerId: orig.id, accountKey: 'apple:u1', idempotencyKey: 'k1' });

  const reinstalled = await createAnonymousPlayer(deps);
  await seed(reinstalled.id, { xp: 40, proofIds: ['pr2'] });
  const r = await claimAccount(deps, { anonPlayerId: reinstalled.id, accountKey: 'apple:u1', idempotencyKey: 'k2' });
  assert.equal(r.mode, 'merged');
  assert.equal(r.targetPlayerId, orig.id);
  assert.equal(r.xpTransferred, 40);
  assert.equal(r.proofsTransferred, 1);
  assert.equal(r.householdOutcome, 'kept');
  assert.equal((await load(orig.id)).xp, 240);
  assert.deepEqual((await load(orig.id)).proofIds, ['pr1', 'pr2']);
  assert.equal((await load(reinstalled.id)).status, 'merged');
  assert.equal((await load(reinstalled.id)).mergedInto, orig.id);
});

test('merge rules: dedupes proofs, transfers household if target has none, keeps target on conflict', async () => {
  const { deps, seed, load } = mk();
  const target = await createAnonymousPlayer(deps);
  await seed(target.id, { xp: 100, proofIds: ['pr1'], householdId: null });
  await claimAccount(deps, { anonPlayerId: target.id, accountKey: 'google:u2', idempotencyKey: 'k1' });

  const anon1 = await createAnonymousPlayer(deps);
  await seed(anon1.id, { xp: 30, proofIds: ['pr1', 'pr2'], householdId: 'h-anon' });
  const r1 = await claimAccount(deps, { anonPlayerId: anon1.id, accountKey: 'google:u2', idempotencyKey: 'k2' });
  assert.equal(r1.householdOutcome, 'transferred');
  assert.equal(r1.proofsTransferred, 1);
  assert.equal((await load(target.id)).householdId, 'h-anon');

  const anon2 = await createAnonymousPlayer(deps);
  await seed(anon2.id, { xp: 20, proofIds: ['pr3'], householdId: 'h-other' });
  const r2 = await claimAccount(deps, { anonPlayerId: anon2.id, accountKey: 'google:u2', idempotencyKey: 'k3' });
  assert.equal(r2.householdOutcome, 'conflict_kept_target');
  assert.equal((await load(target.id)).householdId, 'h-anon');
  assert.equal((await load(target.id)).xp, 150);
  const again = await claimAccount(deps, { anonPlayerId: anon2.id, accountKey: 'google:u2', idempotencyKey: 'k4' });
  assert.equal(again.xpTransferred, 0);
  assert.equal((await load(target.id)).xp, 150);
});

test('claim is atomic on mid-transaction failure and serializes concurrent claims', async () => {
  const failing = mk({ failOnSaveClaim: true });
  const p = await createAnonymousPlayer(failing.deps);
  await failing.seed(p.id, { xp: 80, proofIds: ['pr1'] });
  await assert.rejects(claimAccount(failing.deps, { anonPlayerId: p.id, accountKey: 'passkey:c9', idempotencyKey: 'k1' }));
  assert.equal((await failing.load(p.id)).status, 'anonymous');
  assert.equal((await failing.load(p.id)).accountKey, null);

  const { deps, seed, load } = mk();
  const a = await createAnonymousPlayer(deps);
  await seed(a.id, { xp: 75 });
  const [r1, r2] = await Promise.all([
    claimAccount(deps, { anonPlayerId: a.id, accountKey: 'passkey:c2', idempotencyKey: 'k1' }),
    claimAccount(deps, { anonPlayerId: a.id, accountKey: 'passkey:c2', idempotencyKey: 'k2' }),
  ]);
  assert.equal(r1.targetPlayerId, a.id);
  assert.equal(r2.targetPlayerId, a.id);
  assert.equal((await load(a.id)).xp, 75);
});

test('mergeHousehold keeps the owner household, transfers only into an empty slot and flags conflicts', () => {
  const p = (householdId) => ({ householdId });
  assert.deepEqual(mergeHousehold(p(null), p('h2')), { householdId: 'h2', householdOutcome: 'transferred' });
  assert.deepEqual(mergeHousehold(p('h1'), p('h2')), { householdId: 'h1', householdOutcome: 'conflict_kept_target' });
  assert.deepEqual(mergeHousehold(p('h1'), p('h1')), { householdId: 'h1', householdOutcome: 'kept' });
  assert.deepEqual(mergeHousehold(p('h1'), p(null)), { householdId: 'h1', householdOutcome: 'kept' });
  assert.deepEqual(mergeHousehold(p(null), p(null)), { householdId: null, householdOutcome: 'kept' });
});
