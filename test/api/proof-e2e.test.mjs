import test from 'node:test';
import assert from 'node:assert/strict';
import { xpFor } from '@rift/rules';
import {
  issueNonce, createMemoryNonceStore, createFakeVerifier, createMemoryRateLimiter,
  createMemoryIntakeStore, createMemoryAwardStore, createRecoveryState,
  submitProof, recordVerdict, appealProof, confirmByHousemate,
} from '../../services/api/src/modules/proof/index.ts';
import {
  createMemoryJobQueue, createModelRouter, judgeProof, selectProofProviders,
} from '../../services/workers/src/index.ts';

const setup = (recordings = {}, gated = new Set()) => {
  const clock = { t: 10_000 }, nonces = { store: createMemoryNonceStore(), now: () => clock.t, ttlMs: 60_000 };
  const intake = createMemoryIntakeStore(), aw = createMemoryAwardStore(intake.proofs, intake.outbox);
  const { queue } = createMemoryJobQueue({ now: () => clock.t, visibilityMs: 5000 });
  const router = createModelRouter({ vendors: selectProofProviders('replay', recordings), confidenceThreshold: 0.8, now: () => clock.t });
  let seq = 0;
  const submitDeps = {
    intake: intake.store, nonces, verifier: createFakeVerifier(),
    rateLimiter: createMemoryRateLimiter({ limit: 10, windowMs: 60_000, now: () => clock.t }),
    now: () => clock.t, newId: () => `id-${++seq}`,
  };
  const recovery = {
    proofs: intake.proofs, jobs: intake.jobs, grantOnce: aw.grantOnce, state: createRecoveryState(),
    areHousemates: async (a, b) => new Set(['p1', 'hm1']).has(a) && new Set(['p1', 'hm1']).has(b),
    now: () => clock.t, newId: () => `id-${++seq}`,
  };
  const sink = { async deliver(m) { await recordVerdict({ store: aw.store, gatedTaskTypes: gated, now: () => clock.t }, m); } };
  return { clock, nonces, intake, aw, queue, router, submitDeps, recovery, sink };
};

test('retried submission -> replay judge -> housemate confirmation awards XP once', async () => {
  const env = setup({ 'id-1': { approved: true, confidence: 0.92 } });
  const n = await issueNonce(env.nonces, 'p1', 'r1');
  const req = { riftId: 'r1', taskType: 'chore', effort: 2, nonce: n.value, attestation: { kind: 'placeholder', nonce: n.value, token: null }, onDeviceScore: 0.4 };
  const r1 = await submitProof(env.submitDeps, 'p1', 'k1', req);
  const r2 = await submitProof(env.submitDeps, 'p1', 'k1', req);
  assert.deepEqual(r1, r2);
  const j = env.intake.jobs[0], p = env.intake.proofs.get(j.proofId);
  await env.queue.enqueue({ id: j.id, proofId: p.id, taskType: p.taskType, skipOnDevice: j.skipOnDevice, onDeviceScore: p.onDeviceScore });
  await judgeProof(await env.queue.claim(), { queue: env.queue, router: env.router, sink: env.sink });
  assert.equal(p.status, 'awaiting_confirmation');
  assert.equal(env.aw.awards.size, 0);

  const c1 = await confirmByHousemate(env.recovery, 'hm1', 'ck1', p.id);
  const c2 = await confirmByHousemate(env.recovery, 'hm1', 'ck1', p.id);
  assert.deepEqual(c1, { ok: true, proofId: p.id, xpAwarded: xpFor('chore', 2), duplicate: false });
  assert.deepEqual(c2, { ok: true, proofId: p.id, xpAwarded: 0, duplicate: true });
  assert.equal(env.aw.awards.size, 1);
  assert.equal(env.aw.ledger.length, 1);
});

test('vendor outage holds proof pending; housemate confirmation works and refuses submitter or outsider', async () => {
  const env = setup({}); // missing recording -> vendor fails -> unavailable
  const n = await issueNonce(env.nonces, 'p1', 'r1');
  await submitProof(env.submitDeps, 'p1', 'k1', { riftId: 'r1', taskType: 'chore', effort: 1, nonce: n.value, attestation: { kind: 'placeholder', nonce: n.value, token: null }, onDeviceScore: 0.3 });
  const j = env.intake.jobs[0], p = env.intake.proofs.get(j.proofId);
  await env.queue.enqueue({ id: j.id, proofId: p.id, taskType: p.taskType, skipOnDevice: false, onDeviceScore: 0.3 });
  assert.equal((await judgeProof(await env.queue.claim(), { queue: env.queue, router: env.router, sink: env.sink })).kind, 'pending');
  assert.equal(p.status, 'pending_verification');

  assert.deepEqual(await confirmByHousemate(env.recovery, 'p1', 'ck-self', p.id), { ok: false, error: 'self_confirm_forbidden' });
  assert.deepEqual(await confirmByHousemate(env.recovery, 'stranger', 'ck-out', p.id), { ok: false, error: 'not_housemate' });
  assert.equal((await confirmByHousemate(env.recovery, 'hm1', 'ck-ok', p.id)).ok, true);
  assert.equal(env.aw.awards.size, 1);
});

test('rejected proof refuses confirmation until one-tap appeal enqueues vendor re-judge', async () => {
  const env = setup({ 'id-1': { approved: false, confidence: 0.95, reason: 'messy' } }, new Set(['chore']));
  const n = await issueNonce(env.nonces, 'p1', 'r1');
  await submitProof(env.submitDeps, 'p1', 'k1', { riftId: 'r1', taskType: 'chore', effort: 3, nonce: n.value, attestation: { kind: 'placeholder', nonce: n.value, token: null }, onDeviceScore: 0.2 });
  const j = env.intake.jobs[0], p = env.intake.proofs.get(j.proofId);
  await env.queue.enqueue({ id: j.id, proofId: p.id, taskType: p.taskType, skipOnDevice: false, onDeviceScore: 0.2 });
  await judgeProof(await env.queue.claim(), { queue: env.queue, router: env.router, sink: env.sink });
  assert.equal(p.status, 'rejected');
  assert.deepEqual(await confirmByHousemate(env.recovery, 'hm1', 'ck1', p.id), { ok: false, error: 'invalid_state' });

  const a1 = await appealProof(env.recovery, 'p1', 'ak1', p.id);
  const a2 = await appealProof(env.recovery, 'p1', 'ak1', p.id);
  assert.deepEqual(a1, a2);
  assert.equal(p.status, 'appealed');
  assert.equal(env.intake.jobs.at(-1).skipOnDevice, true);
  assert.equal((await confirmByHousemate(env.recovery, 'hm1', 'ck2', p.id)).ok, true);
  assert.equal(env.aw.awards.get(p.id).xp, xpFor('chore', 3));
});
