import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { xpFor } from '@rift/rules';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import { APPEAL_DECIDE_ISOLATION, createPgAppealStore } from '../../services/api/src/modules/proof/appeal-store-pg.ts';
import { raiseAppeal, queueAppeals, decideAppeal, explainAppeal } from '../../services/api/src/modules/proof/index.ts';
import { DB_URL, skip } from './helper.mjs';
import { assertListForPlayer } from './appeal-list-scenario.mjs';

const SQL = ['appeals.sql', 'xp.sql'].map((f) => readFileSync(new URL(`../../services/api/db/${f}`, import.meta.url), 'utf8')).join('\n');
const proof = (over = {}) => ({ proofId: 'pf-1', playerId: 'p1', status: 'rejected', taskType: 'chore', effort: 2, householdId: 'h1', ...over });

async function withStore(fn) {
  const schema = `t_${randomBytes(6).toString('hex')}`;
  const admin = createPgDb(DB_URL, { max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = createPgDb(DB_URL, { schema, max: 6 });
  try {
    await db.query(SQL);
    let t = 1_700_000_000_123, seq = 0;
    const store = createPgAppealStore(db);
    await fn({ store, tick: (ms = 100) => (t += ms), deps: { store, now: () => t, id: () => `ap-${++seq}` } });
  } finally {
    await db.close();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.close();
  }
}

test('decide names SERIALIZABLE for the overturn race', () => assert.equal(APPEAL_DECIDE_ISOLATION, 'SERIALIZABLE'));

test('pg raise is idempotent by key and proof, round-trips the record, rejects key reuse', { skip }, () => withStore(async ({ deps, store }) => {
  const raise = (key, over = {}) => raiseAppeal(deps, { proof: proof(over), playerId: 'p1', idempotencyKey: key, route: 'housemate' });
  const racing = await Promise.all([raise('k1'), raise('k1'), raise('k2')]);
  assert.equal(racing.filter((r) => r.ok && r.created).length, 1);
  const first = racing.find((r) => r.created).appeal;
  assert.deepEqual(first, { appealId: first.appealId, proofId: 'pf-1', playerId: 'p1', idempotencyKey: first.idempotencyKey, route: 'housemate', householdId: 'h1', taskType: 'chore', effort: 2, status: 'open', createdAt: 1_700_000_000_123, xpAwarded: 0 });
  for (const r of racing) assert.deepEqual(r.appeal, first);
  assert.deepEqual(await store.get(first.appealId), first);
  assert.deepEqual(await raise(first.idempotencyKey, { proofId: 'pf-2' }), { ok: false, error: 'idempotency_conflict' });
  assert.equal(await store.get('missing'), null);
}));

test('pg queue scopes by route and household, excludes appellant, orders FIFO', { skip }, () => withStore(async ({ deps, tick }) => {
  const raise = (proofId, playerId, householdId, route) => raiseAppeal(deps, { proof: proof({ proofId, playerId, householdId }), playerId, idempotencyKey: `k-${proofId}`, route });
  await raise('pf-2', 'p2', 'h1', 'housemate'); tick();
  await raise('pf-1', 'p1', 'h1', 'housemate'); tick();
  await raise('pf-3', 'p3', 'h2', 'housemate');
  await raise('pf-4', 'p1', undefined, 'council');
  assert.deepEqual((await queueAppeals(deps, { route: 'housemate', householdId: 'h1' })).map((a) => a.proofId), ['pf-2', 'pf-1']);
  assert.deepEqual((await queueAppeals(deps, { route: 'housemate', householdId: 'h1', excludePlayerId: 'p2' })).map((a) => a.proofId), ['pf-1']);
  assert.deepEqual((await queueAppeals(deps, { route: 'council' })).map((a) => a.proofId), ['pf-4']);
}));

test('pg overturn race awards rules XP exactly once and explains the outcome', { skip }, () => withStore(async ({ deps, store, tick }) => {
  const { appeal: { appealId: id } } = await raiseAppeal(deps, { proof: proof({ taskType: 'coding', effort: 3 }), playerId: 'p1', idempotencyKey: 'k1', route: 'housemate' });
  tick(5_000);
  assert.deepEqual(await decideAppeal(deps, { appealId: id, outcome: 'overturned', deciderId: 'p1', deciderKind: 'housemate', reason: 'Mine' }), { ok: false, error: 'self_decision' });
  assert.deepEqual(await decideAppeal(deps, { appealId: id, outcome: 'overturned', deciderId: 'c1', deciderKind: 'council', reason: 'Clean' }), { ok: false, error: 'route_mismatch' });
  const results = await Promise.all([1, 2, 3, 4, 5].map((i) => decideAppeal(deps, { appealId: id, outcome: 'overturned', deciderId: `hm-${i}`, deciderKind: 'housemate', reason: 'Sink is spotless.' })));
  const won = results.filter((r) => r.ok);
  assert.equal(won.length, 1);
  assert.equal(results.filter((r) => !r.ok && r.error === 'already_decided').length, 4);
  assert.deepEqual(won[0].xpAward, { appealId: id, proofId: 'pf-1', playerId: 'p1', xp: xpFor('coding', 3), awardedAt: 1_700_000_005_123 });
  assert.deepEqual(await store.listAwards(), [won[0].xpAward]);
  assert.deepEqual(await store.get(id), won[0].appeal);
  assert.equal(won[0].appeal.decidedAt, 1_700_000_005_123);
  assert.deepEqual(await decideAppeal(deps, { appealId: id, outcome: 'upheld', deciderId: 'hm-9', deciderKind: 'housemate', reason: 'Undo' }), { ok: false, error: 'already_decided' });
  assert.equal((await queueAppeals(deps, { route: 'housemate', householdId: 'h1' })).length, 0);
  assert.match((await explainAppeal(deps, id)).summary, /overturned by a housemate \(\+90 XP\): Sink is spotless\./);
}));

test('pg council uphold awards zero XP; unknown appeal is not_found', { skip }, () => withStore(async ({ deps, store }) => {
  const { appeal: { appealId: id } } = await raiseAppeal(deps, { proof: proof({ householdId: undefined }), playerId: 'p1', idempotencyKey: 'k1', route: 'council' });
  const dec = await decideAppeal(deps, { appealId: id, outcome: 'upheld', deciderId: 'council-v1', deciderKind: 'council', reason: 'After photo is blurry.' });
  assert.equal(dec.ok && dec.xpAward === null && dec.appeal.xpAwarded === 0 && dec.appeal.householdId === undefined, true);
  assert.deepEqual(await store.listAwards(), []);
  assert.match((await explainAppeal(deps, id)).summary, /upheld by the model council: After photo is blurry\./);
  assert.deepEqual(await decideAppeal(deps, { appealId: 'missing', outcome: 'upheld', deciderId: 'c1', deciderKind: 'council', reason: 'x' }), { ok: false, error: 'not_found' });
}));

test('pg listForPlayer returns only the caller\'s appeals, newest change first', { skip }, () => withStore(assertListForPlayer));
