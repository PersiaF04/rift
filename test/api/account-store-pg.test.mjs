import test from 'node:test';
import assert from 'node:assert/strict';
import { claimAccount, createAnonymousPlayer, createPgAccountStore } from '../../services/api/src/accounts/index.ts';
import { freshDb, skip } from './helper.mjs';

async function withStore(fn) {
  const { db, done } = await freshDb();
  let n = 0;
  let t = 1_800_000_000_000;
  const store = createPgAccountStore(db);
  const deps = { store, now: () => (t += 1000), newId: () => `p${++n}` };
  const load = (id) => store.tx((tx) => tx.getPlayer(id), { isolation: 'SERIALIZABLE' });
  const proof = (id, player, key = id) => db.query(
    "INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key) VALUES ($1, $2, 'r1', 'chore', 1, $3)", [id, player, key],
  );
  try { await fn({ db, store, deps, load, proof }); } finally { await done(); }
}

test('an anonymous player round-trips through Postgres', { skip }, () => withStore(async ({ deps, load }) => {
  const anon = await createAnonymousPlayer(deps);
  assert.deepEqual(await load(anon.id), { ...anon, proofIds: [] });
  assert.equal(await load('ghost'), null);
}));

test('claim binds the account; a retry replays the stored receipt', { skip }, () => withStore(async ({ deps, load }) => {
  const anon = await createAnonymousPlayer(deps);
  const req = { anonPlayerId: anon.id, accountKey: 'apple:u1', idempotencyKey: 'k1' };
  const first = await claimAccount(deps, req);
  assert.deepEqual([first.mode, first.targetPlayerId], ['claimed', anon.id]);
  assert.deepEqual(await claimAccount(deps, req), first);
  const p = await load(anon.id);
  assert.deepEqual([p.status, p.accountKey, p.claimedAt], ['claimed', 'apple:u1', first.claimedAt]);
}));

test('a merge adds XP, moves proofs and marks the anonymous player merged', { skip }, () => withStore(async ({ db, deps, load, proof }) => {
  const owner = await createAnonymousPlayer(deps);
  await claimAccount(deps, { anonPlayerId: owner.id, accountKey: 'google:g1', idempotencyKey: 'k1' });
  const anon = await createAnonymousPlayer(deps);
  await db.query('UPDATE players SET xp = 70, household_id = $2 WHERE id = $1', [anon.id, 'h1']);
  await proof('pf-a', anon.id);
  await proof('pf-o', owner.id);
  const r = await claimAccount(deps, { anonPlayerId: anon.id, accountKey: 'google:g1', idempotencyKey: 'k2' });
  assert.deepEqual([r.mode, r.xpTransferred, r.proofsTransferred, r.householdOutcome], ['merged', 70, 1, 'transferred']);
  const [o, a] = [await load(owner.id), await load(anon.id)];
  assert.deepEqual([o.xp, o.proofIds, o.householdId], [70, ['pf-a', 'pf-o'], 'h1']);
  assert.deepEqual([a.status, a.mergedInto, a.xp, a.proofIds, a.householdId], ['merged', owner.id, 0, [], null]);
}));

test('two players racing for one account: one claims, the other merges', { skip }, () => withStore(async ({ deps, load }) => {
  const [a, b] = [await createAnonymousPlayer(deps), await createAnonymousPlayer(deps)];
  const rs = await Promise.all([a, b].map((p, i) => claimAccount(deps, { anonPlayerId: p.id, accountKey: 'apple:race', idempotencyKey: `r${i}` })));
  assert.deepEqual(rs.map((r) => r.mode).sort(), ['claimed', 'merged']);
  const winner = rs.find((r) => r.mode === 'claimed').targetPlayerId;
  assert.deepEqual(rs.map((r) => r.targetPlayerId), [winner, winner]);
  assert.equal((await load(winner)).accountKey, 'apple:race');
}));

test('a merge keeps both proofs when the two players used the same client key', { skip }, () => withStore(async ({ db, deps, load, proof }) => {
  const owner = await createAnonymousPlayer(deps);
  await claimAccount(deps, { anonPlayerId: owner.id, accountKey: 'apple:dup', idempotencyKey: 'k1' });
  const anon = await createAnonymousPlayer(deps);
  await proof('pf-o', owner.id, 'same-key');
  await proof('pf-a', anon.id, 'same-key');
  await proof('pf-b', anon.id, 'own-key');
  const r = await claimAccount(deps, { anonPlayerId: anon.id, accountKey: 'apple:dup', idempotencyKey: 'k2' });
  assert.deepEqual([r.mode, r.proofsTransferred], ['merged', 2]);
  assert.deepEqual((await load(owner.id)).proofIds, ['pf-a', 'pf-b', 'pf-o']);
  const keys = (await db.query('SELECT id, idempotency_key FROM proofs ORDER BY id')).rows.map((x) => [x.id, x.idempotency_key]);
  assert.deepEqual(keys, [['pf-a', `same-key:merged:${anon.id}`], ['pf-b', 'own-key'], ['pf-o', 'same-key']]);
}));
