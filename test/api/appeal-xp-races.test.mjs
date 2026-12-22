// Appeal overturn vs the shared per-proof XP grant (#37), real Postgres at SERIALIZABLE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { xpFor } from '@rift/rules';
import { createPgAppealStore } from '../../services/api/src/modules/proof/appeal-store-pg.ts';
import { raiseAppeal, decideAppeal } from '../../services/api/src/modules/proof/index.ts';
import { grantOnce } from '../../services/api/src/modules/progression/index.ts';
import { freshDb, skip } from './helper.mjs';

const proof = { proofId: 'pf-1', playerId: 'p1', status: 'rejected', taskType: 'chore', effort: 2, householdId: 'h1' };

async function harness(t) {
  const { db: pg, done } = await freshDb();
  t.after(done);
  const isolations = [];
  const db = { query: pg.query, tx: (fn, o) => { isolations.push(o?.isolation); return pg.tx(fn, o); } };
  const store = createPgAppealStore(db);
  let seq = 0;
  const deps = { store, now: () => 1_700_000_000_000, id: () => `ap-${++seq}` };
  const { appeal } = await raiseAppeal(deps, { proof, playerId: 'p1', idempotencyKey: 'k1', route: 'housemate' });
  isolations.length = 0;
  const decide = (i, outcome = 'overturned') => decideAppeal(deps, { appealId: appeal.appealId, outcome, deciderId: `hm-${i}`, deciderKind: 'housemate', reason: 'r' });
  const grants = async () => (await pg.query('SELECT proof_id, xp, source FROM xp_grants')).rows;
  return { pg, db, store, appeal, decide, grants, isolations };
}

test('8 concurrent overturns: one grant, one award, seven already_decided, all SERIALIZABLE', { skip }, async (t) => {
  const h = await harness(t);
  const res = await Promise.all(Array.from({ length: 8 }, (_, i) => h.decide(i)));
  assert.equal(res.filter((r) => r.ok).length, 1);
  assert.equal(res.filter((r) => !r.ok && r.error === 'already_decided').length, 7);
  assert.deepEqual(await h.grants(), [{ proof_id: 'pf-1', xp: xpFor('chore', 2), source: 'appeal' }]);
  assert.equal((await h.store.listAwards()).length, 1);
  assert.ok(h.isolations.length > 0 && h.isolations.every((i) => i === 'SERIALIZABLE'), String(h.isolations));
  assert.deepEqual(await h.decide(9), { ok: false, error: 'already_decided' });
  assert.equal((await h.grants()).length, 1);
});

test('overturn racing a direct grant on the same proof pays exactly once', { skip }, async (t) => {
  const h = await harness(t);
  const direct = h.db.tx((tx) => grantOnce(tx, { proofId: 'pf-1', playerId: 'p1', xp: 50, source: 'verdict', now: 1 }), { isolation: 'SERIALIZABLE' });
  const [granted, dec] = await Promise.all([direct, h.decide(1)]);
  const rows = await h.grants();
  assert.equal(rows.length, 1);
  assert.equal(await h.store.listAwards().then((a) => a.length), rows[0].source === 'appeal' ? 1 : 0);
  assert.equal(rows[0].source === 'verdict', granted);
  assert.equal(dec.ok, true);
  assert.equal(dec.xpAward !== null, rows[0].source === 'appeal');
});

test('overturn after an earlier grant pays nothing and records 0 XP', { skip }, async (t) => {
  const h = await harness(t);
  assert.equal(await h.db.tx((tx) => grantOnce(tx, { proofId: 'pf-1', playerId: 'p1', xp: 50, source: 'verdict', now: 1 }), { isolation: 'SERIALIZABLE' }), true);
  const dec = await h.decide(1);
  assert.equal(dec.ok && dec.xpAward === null && dec.appeal.xpAwarded === 0, true);
  assert.deepEqual(await h.store.listAwards(), []);
  assert.equal((await h.grants()).length, 1);
});

test('mixed overturn and upheld race has one winner; a second appeal for one proof cannot exist', { skip }, async (t) => {
  const h = await harness(t);
  const res = await Promise.all([h.decide(1, 'overturned'), h.decide(2, 'upheld'), h.decide(3, 'overturned')]);
  assert.equal(res.filter((r) => r.ok).length, 1);
  assert.ok((await h.grants()).length <= 1);
  await assert.rejects(h.pg.query(`INSERT INTO appeals (appeal_id, proof_id, player_id, idempotency_key, route, task_type, effort, status, created_at) VALUES ('ap-x', 'pf-1', 'p1', 'kx', 'council', 'chore', 2, 'open', now())`), /unique|duplicate/i);
});
