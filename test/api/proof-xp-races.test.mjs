// Race and idempotency suite for proof to XP (#37), against real Postgres at SERIALIZABLE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import {
  createPgProofIntake, createFakeVerifier, createMemoryRateLimiter, issueNonce, submitProof, pruneNonces, NonceLimitError,
} from '../../services/api/src/modules/proof/index.ts';
import { DB_URL, skip } from './helper.mjs';

const SQL = ['proof.sql', 'proof_nonces.sql', 'proof_frames.sql'].map((f) => readFileSync(new URL(`../../services/api/db/${f}`, import.meta.url), 'utf8')).join('\n');

async function harness(t) {
  const schema = `t_${randomBytes(6).toString('hex')}`;
  const admin = createPgDb(DB_URL, { max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pg = createPgDb(DB_URL, { schema, max: 8 });
  await pg.query(SQL);
  t.after(async () => { await pg.close(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.close(); });
  const isolations = [];
  const db = { query: pg.query, tx: (fn, o) => { isolations.push(o?.isolation); return pg.tx(fn, o); } };
  const { intake, nonces: store } = createPgProofIntake(db);
  const now = () => Date.now();
  let seq = 0;
  const deps = {
    intake, nonces: { store, now }, verifier: createFakeVerifier(), attestationMode: 'replay', now,
    rateLimiter: createMemoryRateLimiter({ limit: 100, windowMs: 60_000, now }),
    newId: () => `${schema}-${++seq}`,
  };
  const count = async (table) => Number((await pg.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n);
  const usedAt = async (v) => (await pg.query('SELECT used_at FROM nonces WHERE value = $1', [v])).rows[0].used_at;
  // `isolations` records intake txs only: nonce issue runs READ COMMITTED under a per-player lock (asserted below).
  const nonce = async () => { const n = await issueNonce(deps.nonces, 'p1', 'r1'); isolations.length = 0; return n; };
  return { deps, isolations, count, usedAt, nonce };
}

const req = (nonce) => ({
  riftId: 'r1', taskType: 'chore', effort: 2, nonce,
  attestation: { kind: 'placeholder', nonce, token: null }, afterRef: 'redacted/after.jpg', onDeviceScore: 0.7,
  redaction: { verdict: 'passed', regionCount: 0 },
});

test('8 concurrent duplicate submits plus a late retry: one proof, one job, one outbox row, same receipt', { skip }, async (t) => {
  const h = await harness(t);
  const n = await h.nonce();
  const results = await Promise.all(Array.from({ length: 8 }, () => submitProof(h.deps, 'p1', 'key-1', req(n.value))));
  const retry = await submitProof(h.deps, 'p1', 'key-1', req(n.value));
  const ids = new Set([...results, retry].map((r) => (assert.equal(r.ok, true), r.receipt.proofId)));
  assert.equal(ids.size, 1);
  assert.deepEqual([await h.count('proofs'), await h.count('jobs'), await h.count('outbox')], [1, 1, 1]);
  assert.ok(await h.usedAt(n.value));
  assert.ok(h.isolations.length > 0 && h.isolations.every((i) => i === 'SERIALIZABLE'), String(h.isolations));
});

test('two keys racing one nonce: exactly one proof, the other gets nonce_invalid', { skip }, async (t) => {
  const h = await harness(t);
  const n = await h.nonce();
  const res = await Promise.all(['key-a', 'key-b'].map((k) => submitProof(h.deps, 'p1', k, req(n.value))));
  assert.deepEqual(res.map((r) => r.ok).sort(), [false, true]);
  assert.deepEqual(res.find((r) => !r.ok).error, { kind: 'nonce_invalid' });
  assert.deepEqual([await h.count('proofs'), await h.count('jobs'), await h.count('outbox')], [1, 1, 1]);
});

test('one key racing two nonces: one proof, and the losing nonce is rolled back unused', { skip }, async (t) => {
  const h = await harness(t);
  const [n1, n2] = [await h.nonce(), await h.nonce()];
  const res = await Promise.all([n1, n2].map((n) => submitProof(h.deps, 'p1', 'key-1', req(n.value))));
  assert.ok(res.every((r) => r.ok));
  assert.equal(res[0].receipt.proofId, res[1].receipt.proofId);
  assert.deepEqual([await h.count('proofs'), await h.count('jobs'), await h.count('outbox')], [1, 1, 1]);
  const used = [await h.usedAt(n1.value), await h.usedAt(n2.value)].filter(Boolean);
  assert.equal(used.length, 1, 'only the winning nonce is burned');
});

test('a replayed nonce on a new key after commit is rejected and writes nothing', { skip }, async (t) => {
  const h = await harness(t);
  const n = await h.nonce();
  assert.equal((await submitProof(h.deps, 'p1', 'key-1', req(n.value))).ok, true);
  assert.deepEqual(await submitProof(h.deps, 'p1', 'key-2', req(n.value)), { ok: false, error: { kind: 'nonce_invalid' } });
  assert.deepEqual([await h.count('proofs'), await h.count('jobs'), await h.count('outbox')], [1, 1, 1]);
});

test('concurrent nonce issues never exceed the per-player cap, and prune deletes only expired rows', { skip }, async (t) => {
  const h = await harness(t);
  const deps = { ...h.deps.nonces, maxActive: 3 };
  const r = await Promise.allSettled(Array.from({ length: 8 }, () => issueNonce(deps, 'p1', 'r1')));
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 3);
  assert.ok(r.filter((x) => x.status === 'rejected').every((x) => x.reason instanceof NonceLimitError && x.reason.retryAfterSeconds > 0));
  assert.equal(await h.count('nonces'), 3);
  assert.ok(h.isolations.length === 8 && h.isolations.every((i) => i === 'READ COMMITTED'), String(h.isolations));
  const others = await Promise.all(Array.from({ length: 8 }, (_, i) => issueNonce(deps, `other-${i}`, 'r1')));
  assert.equal(others.length, 8, 'different players never conflict');
  assert.equal(await pruneNonces({ store: deps.store, now: () => Date.now() }), 0);
  assert.equal(await pruneNonces({ store: deps.store, now: () => Date.now() + 10 * 60_000 }), 11);
  assert.equal(await h.count('nonces'), 0);
});
