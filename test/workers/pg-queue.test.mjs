import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgJobQueue } from '../../services/workers/src/pg-queue.ts';
import { createMemoryJobQueue } from '../../services/workers/src/queue.ts';
import { createModelRouter } from '../../services/workers/src/router/modelRouter.ts';
import { runJudgeLoop } from '../../services/workers/src/loop.ts';
import { freshDb, skip } from '../api/helper.mjs';

async function seed(db, n = 1) {
  for (let i = 1; i <= n; i++) {
    await db.query(`INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, on_device_score) VALUES ($1,'pl','r','chore',1,$1,0.4)`, [`p${i}`]);
  }
}
const job = (i) => ({ id: `j${i}`, proofId: `p${i}`, taskType: 'chore', skipOnDevice: false });

test('pg queue: two concurrent claims on one job get exactly one', { skip }, async (t) => {
  const { db, done } = await freshDb(); t.after(done);
  await seed(db);
  const q = createPgJobQueue(db, { visibilityMs: 60_000 });
  await q.enqueue(job(1));
  const got = (await Promise.all([q.claim(), q.claim()])).filter(Boolean);
  assert.equal(got.length, 1);
  assert.equal(got[0].job.taskType, 'chore');
  assert.equal(got[0].job.onDeviceScore, 0.4);
  assert.equal(got[0].attempts, 1);
});

test('pg queue: stale lease cannot ack or fail after redelivery; backoff applies', { skip }, async (t) => {
  const { db, done } = await freshDb(); t.after(done);
  await seed(db);
  const clock = { t: Date.parse('2026-01-01T00:00:00Z') };
  let n = 0;
  const q = createPgJobQueue(db, { now: () => clock.t, visibilityMs: 1000, newLease: () => `L${++n}` });
  await q.enqueue(job(1));
  const first = await q.claim();
  assert.equal(await q.claim(), null);
  clock.t += 1001;
  const second = await q.claim();
  assert.equal(second.attempts, 2);
  assert.equal(await q.ack('j1', first.leaseToken), false);
  assert.equal(await q.fail('j1', first.leaseToken, 10), false);
  assert.equal(await q.fail('j1', second.leaseToken, 5000), true);
  assert.equal(await q.claim(), null);
  clock.t += 5000;
  const third = await q.claim();
  assert.equal(await q.ack('j1', third.leaseToken), true);
  assert.equal(await q.ack('j1', third.leaseToken), false);
  clock.t += 100_000;
  assert.equal(await q.claim(), null);
});

test('judge loop: vendor outage fails the job with backoff, no verdict; retry delivers once', async () => {
  const clock = { t: 1000 };
  const { queue, rows } = createMemoryJobQueue({ now: () => clock.t, visibilityMs: 5000 });
  await queue.enqueue({ ...job(1), onDeviceScore: 0.3 });
  let down = true, calls = 0;
  const cfg = { timeoutMs: 50, failureThreshold: 5, cooldownMs: 100 };
  const router = createModelRouter({
    vendors: [{ vendor: { id: 'v', costCents: 1, async judge() { calls++; if (down) throw new Error('503'); return { approved: true, confidence: 0.99 }; } }, config: cfg }],
    confidenceThreshold: 0.8, now: () => clock.t,
  });
  const delivered = [];
  const deps = { queue, router, sink: { async deliver(m) { delivered.push(m); } }, baseBackoffMs: 2000 };
  assert.deepEqual(await runJudgeLoop(deps), [{ kind: 'pending', reason: 'vendors_unavailable' }]);
  assert.equal(delivered.length, 0);
  assert.equal(rows[0].acked, false);
  down = false;
  assert.deepEqual(await runJudgeLoop(deps), []); // still backing off
  clock.t += 2000;
  const out = await runJudgeLoop(deps);
  assert.equal(out[0].kind, 'delivered');
  assert.equal(delivered.length, 1);
  assert.equal(rows[0].acked, true);
  assert.equal(calls, 2);
});

test('pg queue: maxAttempts parks a poisoned job un-acked instead of retrying forever', { skip }, async (t) => {
  const { db, done } = await freshDb(); t.after(done);
  await seed(db);
  const clock = { t: Date.parse('2026-01-01T00:00:00Z') };
  const q = createPgJobQueue(db, { now: () => clock.t, visibilityMs: 1000, maxAttempts: 2 });
  await q.enqueue(job(1));
  const first = await q.claim();
  assert.equal(await q.fail('j1', first.leaseToken, 10), true);
  clock.t += 10;
  const second = await q.claim();
  assert.equal(second.attempts, 2);
  assert.equal(await q.fail('j1', second.leaseToken, 10), true);
  clock.t += 100_000;
  assert.equal(await q.claim(), null);
  const { rows } = await db.query('SELECT attempts, acked_at FROM jobs WHERE id = $1', ['j1']);
  assert.equal(Number(rows[0].attempts), 2);
  assert.equal(rows[0].acked_at, null);
});

test('memory queue: maxAttempts parks the job once its cap is spent', async () => {
  const clock = { t: 0 };
  const { queue, rows } = createMemoryJobQueue({ now: () => clock.t, visibilityMs: 10, maxAttempts: 1 });
  await queue.enqueue(job(1));
  const c = await queue.claim();
  await queue.fail('j1', c.leaseToken, 0);
  clock.t += 1000;
  assert.equal(await queue.claim(), null);
  assert.equal(rows[0].acked, false);
});

test('judge loop: a job that throws is reported pending and the loop judges the next one', async () => {
  const { queue, rows } = createMemoryJobQueue({ now: () => 0, visibilityMs: 5000 });
  await queue.enqueue({ ...job(1), onDeviceScore: 0.99 });
  await queue.enqueue({ ...job(2), onDeviceScore: 0.99 });
  let acks = 0;
  const flaky = { ...queue, async ack(id, lease) { if (++acks === 1) throw new Error('db down'); return queue.ack(id, lease); } };
  const deps = { queue: flaky, router: { async route() { throw new Error('unused'); } }, sink: { async deliver() {} } };
  const out = await runJudgeLoop(deps);
  assert.deepEqual(out, [{ kind: 'pending', reason: 'judge_error' }, { kind: 'delivered', vendorId: 'on_device', approved: true }]);
  assert.deepEqual(rows.map((r) => r.acked), [false, true]);
});
