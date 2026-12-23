import test from 'node:test';
import assert from 'node:assert/strict';
import {
  issueNonce, createMemoryNonceStore, createFakeVerifier,
  createMemoryRateLimiter, createMemoryIntakeStore, submitProof,
} from '../../services/api/src/modules/proof/index.ts';
import { ApiErrorSchema } from '@rift/contracts';
import { AI_ROUTES, createMemoryBucketRedis, rateLimitGuard, rateLimitedResponse } from '../../services/api/src/limits/index.ts';

const mk = (opts = {}) => {
  const clock = { t: 1_000_000 }, nonces = { store: createMemoryNonceStore(), now: () => clock.t, ttlMs: 60_000 };
  const mem = createMemoryIntakeStore();
  let seq = 0;
  const deps = {
    intake: mem.store, nonces, verifier: opts.verifier ?? createFakeVerifier(), attestationMode: 'replay',
    rateLimiter: createMemoryRateLimiter({ limit: opts.limit ?? 10, windowMs: 60_000, now: () => clock.t }),
    now: () => clock.t, newId: () => `id-${++seq}`,
  };
  return { clock, nonces, mem, deps };
};

const req = (nonce) => ({
  riftId: 'r1', taskType: 'chore', effort: 2, nonce,
  attestation: { kind: 'placeholder', nonce, token: null },
  beforeRef: 'redacted/before.jpg', afterRef: 'redacted/after.jpg', onDeviceScore: 0.5,
});

test('idempotent retry and 5x concurrent submit produce one proof, one job and identical receipts', async () => {
  const { deps, nonces, mem } = mk();
  const n = await issueNonce(nonces, 'p1', 'r1');
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => submitProof(deps, 'p1', 'key-1', req(n.value))));
  const retry = await submitProof(deps, 'p1', 'key-1', req(n.value));
  for (const r of [...results, retry]) assert.deepEqual(r, { ok: true, receipt: { proofId: 'id-1', status: 'pending_verification' } });
  assert.equal(mem.proofs.size, 1);
  assert.equal(mem.jobs.length, 1);
  assert.equal(mem.outbox.length, 1);
});

test('two different keys racing one nonce: one wins and one gets nonce_invalid', async () => {
  const { deps, nonces, mem } = mk();
  const n = await issueNonce(nonces, 'p1', 'r1');
  const [a, b] = await Promise.all([submitProof(deps, 'p1', 'key-a', req(n.value)), submitProof(deps, 'p1', 'key-b', req(n.value))]);
  assert.equal([a, b].filter((r) => r.ok).length, 1);
  assert.deepEqual([a, b].find((r) => !r.ok), { ok: false, error: { kind: 'nonce_invalid' } });
  assert.equal(mem.proofs.size, 1);
});

test('attestation failure writes no proof, consumes no nonce, and enqueues no job', async () => {
  const { deps, nonces, mem } = mk({ verifier: createFakeVerifier({ reason: 'bad_sig' }) });
  const n = await issueNonce(nonces, 'p1', 'r1');
  assert.deepEqual(await submitProof(deps, 'p1', 'key-1', req(n.value)), { ok: false, error: { kind: 'attestation_failed', reason: 'bad_sig' } });
  assert.equal(mem.proofs.size, 0);
  assert.equal(mem.jobs.length, 0);
  deps.verifier = createFakeVerifier();
  assert.equal((await submitProof(deps, 'p1', 'key-1', req(n.value))).ok, true);
});

test('per-user rate limit returns 429 retryAfterSeconds and isolates users', async () => {
  const { deps, nonces, clock } = mk({ limit: 1 });
  const n1 = await issueNonce(nonces, 'p1', 'r1'), n2 = await issueNonce(nonces, 'p2', 'r1');
  assert.equal((await submitProof(deps, 'p1', 'k1', req(n1.value))).ok, true);
  clock.t += 10_000;
  assert.deepEqual(await submitProof(deps, 'p1', 'k2', req(n1.value)), { ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 50, response: rateLimitedResponse(50) } });
  assert.equal((await submitProof(deps, 'p2', 'k1', req(n2.value))).ok, true);
});

test('the Redis guard limits POST /proofs per device, before the nonce is spent, with the contracts 429 body', async () => {
  const { deps: base, nonces, mem } = mk();
  const routes = { 'POST /proofs': { ...AI_ROUTES['POST /proofs'], perPlayer: { capacity: 5, refillPerSec: 1 }, perDevice: { capacity: 1, refillPerSec: 0.25 } } };
  const seen = [];
  const guard = rateLimitGuard({ redis: createMemoryBucketRedis(), now: () => 0, routes });
  const { rateLimiter: _, ...rest } = base;
  const deps = { ...rest, guard: (r) => (seen.push(r), guard(r)) };
  const dev = { installId: 'inst-1', attestedDeviceId: 'att-1' };
  const n1 = await issueNonce(nonces, 'p1', 'r1'), n2 = await issueNonce(nonces, 'p2', 'r1');
  assert.equal((await submitProof(deps, 'p1', 'k1', req(n1.value), dev)).ok, true);
  const denied = await submitProof(deps, 'p2', 'k1', req(n2.value), dev);
  assert.equal(denied.ok, false);
  assert.equal(denied.error.kind, 'rate_limited');
  assert.equal(denied.error.retryAfterSeconds, 4);
  assert.equal(denied.error.response.status, 429);
  assert.equal(denied.error.response.headers['retry-after'], '4');
  assert.equal(ApiErrorSchema.safeParse(denied.error.response.body).success, true);
  assert.deepEqual(seen[1], { route: 'POST /proofs', playerId: 'p2', ...dev });
  assert.equal(mem.proofs.size, 1);
  assert.equal((await submitProof(deps, 'p2', 'k1', req(n2.value), { installId: 'inst-2' })).ok, true, 'denial left the nonce unspent');
});
