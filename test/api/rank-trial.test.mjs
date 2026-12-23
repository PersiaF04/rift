import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryTrialStore,
  getActiveTrial,
  recordTrialProof,
  startTrial,
} from '../../services/api/src/modules/progression/index.ts';

const mk = (players) => {
  const clock = { t: 1_000_000 };
  const store = createMemoryTrialStore(players);
  return { clock, store, deps: { store, now: () => clock.t, ttlMs: 10_000 } };
};

test('eligibility gates startTrial: below threshold, max rank S, and open trial', async () => {
  const { deps } = mk({
    low: { rank: 'E', totalXp: 499 },
    cap: { rank: 'S', totalXp: 99_999 },
    ok: { rank: 'E', totalXp: 500 },
  });
  assert.deepEqual(await startTrial(deps, 'low', 'k1'), { ok: false, reason: 'below_threshold' });
  assert.deepEqual(await startTrial(deps, 'cap', 'k2'), { ok: false, reason: 'max_rank' });
  const started = await startTrial(deps, 'ok', 'k3');
  assert.equal(started.ok && started.trial.targetRank === 'D', true);
  assert.deepEqual(await startTrial(deps, 'ok', 'k4'), { ok: false, reason: 'open_trial' });
});

test('startTrial is idempotent on startKey and concurrent starts resolve to one', async () => {
  const { deps } = mk({ p1: { rank: 'E', totalXp: 500 }, p2: { rank: 'D', totalXp: 1500 } });
  const a = await startTrial(deps, 'p1', 'same-key');
  const b = await startTrial(deps, 'p1', 'same-key');
  assert.equal(a.ok && b.ok && a.trial.id === b.trial.id, true);

  const race = await Promise.all(['r1', 'r2', 'r3'].map((k) => startTrial(deps, 'p2', k)));
  assert.equal(race.filter((r) => r.ok).length, 1);
});

test('open trial resumes after app is closed and expires at deadline', async () => {
  const { clock, store, deps } = mk({ p1: { rank: 'E', totalXp: 500 } });
  const started = await startTrial(deps, 'p1', 'k1');
  assert.equal(started.ok, true);

  // Simulate app close + reopen with fresh deps on the same store.
  const reopened = { store, now: () => clock.t, ttlMs: 10_000 };
  const resumed = await getActiveTrial(reopened, 'p1');
  assert.equal(resumed.id, started.trial.id);
  assert.equal(resumed.tasks.length, 2);

  clock.t += 10_000;
  assert.equal(await getActiveTrial(reopened, 'p1'), null);
  const fresh = await startTrial(reopened, 'p1', 'k2');
  assert.equal(fresh.ok && fresh.trial.id !== started.trial.id, true);
});

test('server-decided pass resumes mid-trial after close, blocks proof reuse, and promotes with outbox event', async () => {
  const { clock, store, deps } = mk({ p1: { rank: 'E', totalXp: 550 } });
  const { trial } = await startTrial(deps, 'p1', 'k1');
  const [first, second] = trial.tasks;

  // Partial approval keeps trial open and does not promote.
  const r1 = await recordTrialProof(deps, 'p1', trial.id, first.id, 'proof-1');
  assert.equal(r1.ok && !r1.promoted && r1.trial.status === 'open', true);
  assert.equal((await store.getPlayer('p1')).rank, 'E');
  // Retrying the same (taskId, proofId) is idempotent; reusing proofId on another task is rejected.
  assert.equal((await recordTrialProof(deps, 'p1', trial.id, first.id, 'proof-1')).ok, true);
  assert.deepEqual(await recordTrialProof(deps, 'p1', trial.id, second.id, 'proof-1'), { ok: false, reason: 'proof_reused' });

  // Simulate app close + reopen: task 1 remains approved and task 2 pending.
  const reopened = { store, now: () => clock.t, ttlMs: 10_000 };
  const resumed = await getActiveTrial(reopened, 'p1');
  assert.equal(resumed.tasks[0].status, 'approved');
  assert.equal(resumed.tasks[1].status, 'pending');

  // Approving final task passes trial, promotes E -> D, and records outbox event.
  const r2 = await recordTrialProof(reopened, 'p1', resumed.id, second.id, 'proof-2');
  assert.equal(r2.ok && r2.promoted && r2.trial.status === 'passed', true);
  assert.deepEqual(await store.getPlayer('p1'), { rank: 'D', totalXp: 550 });
  assert.equal(store.outbox.length, 1);
  assert.equal(store.outbox[0].kind, 'progression.rank_promoted');
  assert.equal(store.outbox[0].toRank, 'D');
  // Exact retry of the final proof is idempotent; a different proof on a passed trial is rejected.
  const retryFinal = await recordTrialProof(reopened, 'p1', resumed.id, second.id, 'proof-2');
  assert.equal(retryFinal.ok && !retryFinal.promoted && store.outbox.length === 1, true);
  assert.deepEqual(await recordTrialProof(reopened, 'p1', resumed.id, second.id, 'proof-3'), { ok: false, reason: 'not_open' });
});

test('concurrent proofs preserve both approvals and emit exactly one promotion', async () => {
  const { store, deps } = mk({ p1: { rank: 'E', totalXp: 500 } });
  const { trial } = await startTrial(deps, 'p1', 'k1');
  const [a, b] = await Promise.all([
    recordTrialProof(deps, 'p1', trial.id, 't1', 'p-1'),
    recordTrialProof(deps, 'p1', trial.id, 't2', 'p-2'),
  ]);
  assert.equal(a.ok && b.ok && Number(a.promoted) + Number(b.promoted) === 1, true);
  assert.equal((await store.getPlayer('p1')).rank, 'D');
  assert.equal(store.outbox.length, 1);
});

test('recordTrialProof rejects expired trials, wrong player, and unknown tasks', async () => {
  const { clock, deps } = mk({ p1: { rank: 'E', totalXp: 500 } });
  const { trial } = await startTrial(deps, 'p1', 'k1');
  assert.deepEqual(await recordTrialProof(deps, 'other', trial.id, 't1', 'p'), { ok: false, reason: 'not_found' });
  assert.deepEqual(await recordTrialProof(deps, 'p1', trial.id, 'nope', 'p'), { ok: false, reason: 'unknown_task' });
  clock.t += 10_000;
  assert.deepEqual(await recordTrialProof(deps, 'p1', trial.id, 't1', 'p'), { ok: false, reason: 'expired' });
});
