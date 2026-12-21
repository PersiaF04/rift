import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import {
  issueNonce, consumeNonce, pruneNonces, createMemoryNonceStore, createFakeVerifier, NonceLimitError, DEFAULT_MAX_ACTIVE_NONCES,
} from '../../services/api/src/modules/proof/index.ts';

const mk = () => {
  const clock = { t: 1_000_000 };
  return { clock, deps: { store: createMemoryNonceStore(), now: () => clock.t, ttlMs: 1000 } };
};

test('nonce is single-use', async () => {
  const { deps } = mk();
  const n = await issueNonce(deps, 'p1', 'r1');
  assert.equal(await consumeNonce(deps, 'p1', 'r1', n.value), true);
  assert.equal(await consumeNonce(deps, 'p1', 'r1', n.value), false);
});

test('concurrent consumers: exactly one wins', async () => {
  const { deps } = mk();
  const n = await issueNonce(deps, 'p1', 'r1');
  const r = await Promise.all([1, 2, 3, 4, 5].map(() => consumeNonce(deps, 'p1', 'r1', n.value)));
  assert.equal(r.filter(Boolean).length, 1);
});

test('nonce expires', async () => {
  const { deps, clock } = mk();
  const n = await issueNonce(deps, 'p1', 'r1');
  clock.t += 1000;
  assert.equal(await consumeNonce(deps, 'p1', 'r1', n.value), false);
});

test('nonce is bound to player and Rift, and a wrong try does not burn it', async () => {
  const { deps } = mk();
  const n = await issueNonce(deps, 'p1', 'r1');
  assert.equal(await consumeNonce(deps, 'p2', 'r1', n.value), false);
  assert.equal(await consumeNonce(deps, 'p1', 'r2', n.value), false);
  assert.equal(await consumeNonce(deps, 'p1', 'r1', 'unknown'), false);
  assert.equal(await consumeNonce(deps, 'p1', 'r1', n.value), true);
});

test('nonces are distinct and expiresAt is ISO', async () => {
  const { deps } = mk();
  const a = await issueNonce(deps, 'p1', 'r1');
  const b = await issueNonce(deps, 'p1', 'r1');
  assert.notEqual(a.value, b.value);
  assert.equal(a.expiresAt, new Date(1_001_000).toISOString());
});

test('fake attestation verifier: ok, nonce mismatch, forced failure', async () => {
  const att = { kind: 'placeholder', nonce: 'n1', token: null };
  assert.deepEqual(await createFakeVerifier().verify(att, 'n1'), { ok: true });
  assert.deepEqual(await createFakeVerifier().verify(att, 'n2'), { ok: false, reason: 'nonce_mismatch' });
  assert.deepEqual(await createFakeVerifier({ reason: 'bad_token' }).verify(att, 'n1'), { ok: false, reason: 'bad_token' });
});

test('per-player cap on active nonces: 429-style error with Retry-After, other players unaffected', async () => {
  const { deps, clock } = mk();
  deps.maxActive = 2;
  const a = await issueNonce(deps, 'p1', 'r1');
  clock.t += 400;
  await issueNonce(deps, 'p1', 'r2');
  await assert.rejects(issueNonce(deps, 'p1', 'r1'), (e) => e instanceof NonceLimitError && e.retryAfterSeconds === 1);
  assert.ok(await issueNonce(deps, 'p2', 'r1'));
  assert.equal(await consumeNonce(deps, 'p1', 'r1', a.value), true);
  assert.ok(await issueNonce(deps, 'p1', 'r1'), 'a consumed nonce frees a slot');
});

test('expired nonces stop counting toward the cap', async () => {
  const { deps, clock } = mk();
  deps.maxActive = 1;
  await issueNonce(deps, 'p1', 'r1');
  await assert.rejects(issueNonce(deps, 'p1', 'r1'), NonceLimitError);
  clock.t += 1000;
  assert.ok(await issueNonce(deps, 'p1', 'r1'));
});

test('concurrent issue never exceeds the cap', async () => {
  const { deps } = mk();
  deps.maxActive = 3;
  const r = await Promise.allSettled([1, 2, 3, 4, 5, 6].map(() => issueNonce(deps, 'p1', 'r1')));
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 3);
  assert.equal(DEFAULT_MAX_ACTIVE_NONCES > 0, true);
});

test('pruneNonces deletes only expired rows, used or not', async () => {
  const { deps, clock } = mk();
  const used = await issueNonce(deps, 'p1', 'r1');
  await consumeNonce(deps, 'p1', 'r1', used.value);
  await issueNonce(deps, 'p2', 'r1');
  clock.t += 500;
  const fresh = await issueNonce(deps, 'p1', 'r1');
  assert.equal(await pruneNonces(deps), 0);
  clock.t += 500;
  assert.equal(await pruneNonces(deps), 2);
  assert.equal(await pruneNonces(deps), 0);
  assert.equal(await consumeNonce(deps, 'p1', 'r1', fresh.value), true);
});

test('proof_nonces.sql runs after proof.sql and indexes expires_at and active nonces per player', async () => {
  const sql = await readFile(new URL('../../services/api/db/proof_nonces.sql', import.meta.url), 'utf8');
  assert.match(sql, /CREATE INDEX IF NOT EXISTS nonces_expires_at_idx ON nonces \(expires_at\);/);
  assert.match(sql, /nonces_player_active_idx ON nonces \(player_id, expires_at\) WHERE used_at IS NULL;/);
  const names = (await readdir(new URL('../../services/api/db/', import.meta.url))).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(names.indexOf('proof.sql') < names.indexOf('proof_nonces.sql'));
});
