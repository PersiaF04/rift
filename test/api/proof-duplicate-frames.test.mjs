// Server-side duplicate frame rejection (E3.R6, #169): memory store always, Postgres when DATABASE_URL is set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import {
  clientDataHash, createFakeVerifier, createMemoryIntakeStore, createMemoryNonceStore, createMemoryRateLimiter,
  createPgProofIntake, issueNonce, submitProof,
} from '../../services/api/src/modules/proof/index.ts';
import { DB_URL, skip } from './helper.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const SQL = ['proof.sql', 'proof_frames.sql'].map((f) => readFileSync(new URL(`../../services/api/db/${f}`, import.meta.url), 'utf8')).join('\n');

function memHarness() {
  const mem = createMemoryIntakeStore();
  return { intake: mem.store, nonces: createMemoryNonceStore(), count: async () => mem.proofs.size };
}

async function pgHarness(t) {
  const schema = `t_${randomBytes(6).toString('hex')}`;
  const admin = createPgDb(DB_URL, { max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pg = createPgDb(DB_URL, { schema, max: 8 });
  await pg.query(SQL);
  t.after(async () => { await pg.close(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.close(); });
  const { intake, nonces } = createPgProofIntake(pg);
  return { intake, nonces, count: async () => Number((await pg.query('SELECT count(*)::int AS n FROM proofs')).rows[0].n) };
}

function mk({ intake, nonces }) {
  const now = () => Date.now();
  let seq = 0;
  const deps = {
    intake, nonces: { store: nonces, now }, verifier: createFakeVerifier(), now, newId: () => `id-${randomBytes(4).toString('hex')}-${++seq}`,
    rateLimiter: createMemoryRateLimiter({ limit: 100, windowMs: 60_000, now }),
  };
  const submit = async (player, key, before, after) => {
    const n = await issueNonce(deps.nonces, player, 'r1');
    const b = { nonce: n.value, riftId: 'r1', beforeSha256: sha(before), afterSha256: sha(after) };
    const attestation = { kind: 'app_attest', nonce: n.value, token: 't', clientDataHash: clientDataHash(b) };
    return { nonce: n.value, res: await submitProof(deps, player, key, { riftId: 'r1', taskType: 'chore', effort: 2, nonce: n.value, attestation, ...b, redaction: { verdict: 'passed', regionCount: 0, beforeSha256: b.beforeSha256, afterSha256: b.afterSha256 } }) };
  };
  return { deps, submit };
}

const DUP = { ok: false, error: { kind: 'duplicate_frame' } };

for (const [name, harness, opts] of [['memory', async () => memHarness(), {}], ['postgres', pgHarness, { skip }]]) {
  test(`${name}: reused before or after frame is rejected across players, keys and positions`, opts, async (t) => {
    const h = await harness(t), { submit } = mk(h);
    assert.equal((await submit('p1', 'k1', 'b1', 'a1')).res.ok, true);
    assert.deepEqual((await submit('p1', 'k2', 'b2', 'a1')).res, DUP);
    assert.deepEqual((await submit('p2', 'k1', 'b1', 'a2')).res, DUP);
    assert.deepEqual((await submit('p2', 'k3', 'a1', 'a3')).res, DUP, 'an old after frame reused as before');
    assert.equal((await submit('p1', 'k4', 'b4', 'a4')).res.ok, true);
    assert.equal(await h.count(), 2);
  });

  test(`${name}: identical before/after is rejected and a rejected duplicate does not burn its nonce`, opts, async (t) => {
    const h = await harness(t), { deps, submit } = mk(h);
    assert.deepEqual((await submit('p1', 'k1', 'same', 'same')).res, DUP);
    await submit('p1', 'k1', 'b1', 'a1');
    const { nonce, res } = await submit('p1', 'k2', 'b1', 'a9');
    assert.deepEqual(res, DUP);
    assert.equal(await deps.nonces.store.consume(nonce, 'p1', 'r1', Date.now()), true);
  });

  test(`${name}: an idempotent retry of the same proof still returns its receipt`, opts, async (t) => {
    const h = await harness(t), { submit } = mk(h);
    const first = (await submit('p1', 'k1', 'b1', 'a1')).res;
    assert.deepEqual((await submit('p1', 'k1', 'b1', 'a1')).res, first);
  });
}

test('postgres: concurrent submits of one frame from different players commit exactly one proof', { skip }, async (t) => {
  const h = await pgHarness(t), { submit } = mk(h);
  const res = await Promise.all(['p1', 'p2', 'p3', 'p4'].map((p, i) => submit(p, `k-${p}`, `b-${i}`, 'shared-after')));
  assert.equal(res.filter((r) => r.res.ok).length, 1);
  assert.ok(res.filter((r) => !r.res.ok).every((r) => r.res.error.kind === 'duplicate_frame'));
  assert.equal(await h.count(), 1);
});
