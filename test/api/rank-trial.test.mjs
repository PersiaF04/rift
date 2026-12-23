import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryTrialStore, getActiveTrial, startTrial } from '../../services/api/src/modules/progression/index.ts';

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
