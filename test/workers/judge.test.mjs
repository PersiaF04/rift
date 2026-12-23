import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryJobQueue } from '../../services/workers/src/queue.ts';
import { createModelRouter } from '../../services/workers/src/router/modelRouter.ts';
import { judgeProof } from '../../services/workers/src/judge.ts';
import { selectProofProviders } from '../../services/workers/src/providers/replay.ts';

const mkJob = (over = {}) => ({
  id: 'j1', proofId: 'p1', taskType: 'chore', skipOnDevice: false, onDeviceScore: 0.4, ...over,
});

test('confident on-device score delivers verdict without calling any cloud vendor', async () => {
  const clock = { t: 1000 }, { queue, rows } = createMemoryJobQueue({ now: () => clock.t, visibilityMs: 5000 });
  const delivered = [];
  let vendorCalls = 0;
  const router = createModelRouter({
    vendors: [{ vendor: { id: 'v', costCents: 1, async judge() { vendorCalls++; return { approved: true, confidence: 1 }; } }, config: { timeoutMs: 50, failureThreshold: 2, cooldownMs: 100 } }],
    confidenceThreshold: 0.8, now: () => clock.t,
  });
  await queue.enqueue(mkJob({ onDeviceScore: 0.92 }));
  const res = await judgeProof(await queue.claim(), { queue, router, sink: { async deliver(m) { delivered.push(m); } } });
  assert.deepEqual(res, { kind: 'delivered', vendorId: 'on_device', approved: true });
  assert.equal(vendorCalls, 0);
  assert.equal(delivered.length, 1);
  assert.equal(rows[0].acked, true);
});

test('vendor failure holds proof pending with backoff and never delivers a rejection', async () => {
  const clock = { t: 1000 }, { queue, rows } = createMemoryJobQueue({ now: () => clock.t, visibilityMs: 5000 });
  const delivered = [];
  const router = createModelRouter({
    vendors: [{ vendor: { id: 'down', costCents: 1, async judge() { throw new Error('503'); } }, config: { timeoutMs: 50, failureThreshold: 2, cooldownMs: 100 } }],
    confidenceThreshold: 0.8, now: () => clock.t,
  });
  await queue.enqueue(mkJob());
  const res = await judgeProof(await queue.claim(), { queue, router, sink: { async deliver(m) { delivered.push(m); } }, baseBackoffMs: 2000 });
  assert.deepEqual(res, { kind: 'pending', reason: 'vendors_unavailable' });
  assert.equal(delivered.length, 0);
  assert.equal(rows[0].acked, false);
  assert.equal(rows[0].runAfter, 3000);
});

test('lease-safe redelivery after crash: stale worker cannot ack newer claim', async () => {
  const clock = { t: 1000 }, { queue, rows } = createMemoryJobQueue({ now: () => clock.t, visibilityMs: 5000 });
  await queue.enqueue(mkJob());
  const c1 = await queue.claim();
  assert.equal(await queue.claim(), null);
  clock.t += 5000;
  const c2 = await queue.claim();
  assert.notEqual(c2.leaseToken, c1.leaseToken);
  assert.equal(await queue.ack(c1.job.id, c1.leaseToken), false);
  assert.equal(rows[0].acked, false);
  assert.equal(await queue.ack(c2.job.id, c2.leaseToken), true);
  assert.equal(rows[0].acked, true);
});

test('RIFT_PROVIDERS=replay serves recorded responses, misses do not trip breaker, unknown throws', async () => {
  const clock = { t: 1000 }, { queue } = createMemoryJobQueue({ now: () => clock.t, visibilityMs: 5000 });
  const vendors = selectProofProviders('replay', { p1: { approved: true, confidence: 0.91 } });
  const router = createModelRouter({ vendors, confidenceThreshold: 0.8, now: () => clock.t });
  const delivered = [];
  for (const id of ['m1', 'm2', 'm3', 'm4']) {
    await queue.enqueue(mkJob({ id, proofId: id, skipOnDevice: true }));
    const r = await judgeProof(await queue.claim(), { queue, router, sink: { async deliver(m) { delivered.push(m); } } });
    assert.deepEqual(r, { kind: 'pending', reason: 'low_confidence' }); // unsure is held, never a rejection
  }
  assert.equal(delivered.length, 0);
  await queue.enqueue(mkJob({ id: 'j-ok', proofId: 'p1', skipOnDevice: true, onDeviceScore: 0.99 }));
  const res = await judgeProof(await queue.claim(), { queue, router, sink: { async deliver(m) { delivered.push(m); } } });
  assert.deepEqual(res, { kind: 'delivered', vendorId: 'replay-vision', approved: true });
  assert.equal(delivered[0].vendorId, 'replay-vision');
  assert.throws(() => selectProofProviders('openai', {}), /Unknown RIFT_PROVIDERS/);
});

test('failed verdict delivery holds the job pending and the retry reuses the message id', async () => {
  const clock = { t: 1000 }, { queue, rows } = createMemoryJobQueue({ now: () => clock.t, visibilityMs: 5000 });
  const router = createModelRouter({ vendors: [], confidenceThreshold: 0.8, now: () => clock.t });
  const seen = []; let down = true;
  const sink = { async deliver(m) { seen.push(m.messageId); if (down) throw new Error('api 503'); } };
  await queue.enqueue(mkJob({ onDeviceScore: 0.95 }));
  assert.deepEqual(await judgeProof(await queue.claim(), { queue, router, sink, baseBackoffMs: 500 }),
    { kind: 'pending', reason: 'delivery_failed' });
  assert.equal(rows[0].acked, false);
  assert.equal(rows[0].runAfter, 1500);
  assert.equal(await queue.claim(), null);
  clock.t = 1500; down = false;
  const retry = await judgeProof(await queue.claim(), { queue, router, sink });
  assert.deepEqual([retry.kind, rows[0].acked], ['delivered', true]);
  assert.deepEqual(seen, ['j1:verdict', 'j1:verdict']);
});

test('a replay recording that is absent or holds no verdict answers missing_recording, never undefined', async () => {
  const [{ vendor }] = selectProofProviders('replay', { p1: undefined });
  const missing = { approved: false, confidence: 0, reason: 'missing_recording' };
  assert.deepEqual(await vendor.judge({ proofId: 'p1', taskType: 'chore' }), missing);
  assert.deepEqual(await vendor.judge({ proofId: 'p2', taskType: 'chore' }), missing);
});
