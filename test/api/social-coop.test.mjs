import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryCoopStore,
  openCoopRift,
  recordContribution,
  settleCoopRift,
} from '../../services/api/src/modules/social/index.ts';

const yieldTick = () => new Promise((r) => setTimeout(r, 1));
const mkDeps = (onLock) => {
  let t = 1_700_000_000_000;
  return { store: createMemoryCoopStore(onLock ? { onLock } : undefined), now: () => new Date(t += 1000) };
};

test('async co-op lifecycle: deep clean contributions settle to 100% shares', async () => {
  const deps = mkDeps();
  await openCoopRift(deps, { id: 'r1', householdId: 'h1', title: 'Deep clean', totalXp: 90 });
  assert.deepEqual(await settleCoopRift(deps, 'r1'), { ok: false, reason: 'no_contributions' });
  await recordContribution(deps, { riftId: 'r1', idempotencyKey: 'k1', playerId: 'alex', units: 2 });
  await recordContribution(deps, { riftId: 'r1', idempotencyKey: 'k2', playerId: 'sam', units: 1 });
  const res = await settleCoopRift(deps, 'r1');
  assert.equal(res.ok, true);
  assert.deepEqual(res.settlement.shares, [
    { playerId: 'alex', units: 2, sharePercent: 67, xp: 60 },
    { playerId: 'sam', units: 1, sharePercent: 33, xp: 30 },
  ]);
  assert.equal(res.settlement.shares.reduce((a, s) => a + s.sharePercent, 0), 100);
});

test('validates inputs and reports not_found on unknown Rift', async () => {
  const deps = mkDeps();
  await assert.rejects(() => openCoopRift(deps, { id: 'r1', householdId: 'h1', title: 'Bad', totalXp: 0 }), RangeError);
  await openCoopRift(deps, { id: 'r1', householdId: 'h1', title: 'Clean', totalXp: 60 });
  await assert.rejects(() => recordContribution(deps, { riftId: 'r1', idempotencyKey: 'k1', playerId: 'a', units: 0 }), RangeError);
  await assert.rejects(() => recordContribution(deps, { riftId: 'r1', idempotencyKey: 'k2', playerId: 'a', units: 1.5 }), RangeError);
  assert.deepEqual(await recordContribution(deps, { riftId: 'missing', idempotencyKey: 'k1', playerId: 'a', units: 1 }), { ok: false, reason: 'not_found' });
  assert.deepEqual(await settleCoopRift(deps, 'missing'), { ok: false, reason: 'not_found' });
});

test('race: concurrent duplicate idempotency keys count once', async () => {
  const deps = mkDeps(yieldTick);
  await openCoopRift(deps, { id: 'r1', householdId: 'h1', title: 'Deep clean', totalXp: 100 });
  const results = await Promise.all([1, 2, 3, 4].map(() =>
    recordContribution(deps, { riftId: 'r1', idempotencyKey: 'same-key', playerId: 'alex', units: 5 }),
  ));
  assert.equal(results.filter((r) => r.ok && !r.deduplicated).length, 1);
  assert.equal(results.filter((r) => r.ok && r.deduplicated).length, 3);
  const state = await deps.store.get('r1');
  assert.equal(state.contributions.length, 1);
});

test('race: concurrent settle callers produce exactly one winner', async () => {
  const deps = mkDeps(yieldTick);
  await openCoopRift(deps, { id: 'r1', householdId: 'h1', title: 'Deep clean', totalXp: 100 });
  await recordContribution(deps, { riftId: 'r1', idempotencyKey: 'k1', playerId: 'alex', units: 1 });
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => settleCoopRift(deps, 'r1')));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(results.filter((r) => !r.ok && r.reason === 'already_settled').length, 4);
});

test('race: concurrent contributions and settle never lose updates or break 100% sum', async () => {
  const deps = mkDeps(yieldTick);
  await openCoopRift(deps, { id: 'r1', householdId: 'h1', title: 'Deep clean', totalXp: 120 });
  await recordContribution(deps, { riftId: 'r1', idempotencyKey: 'seed', playerId: 'p0', units: 2 });
  const ops = await Promise.all([
    recordContribution(deps, { riftId: 'r1', idempotencyKey: 'k1', playerId: 'p1', units: 3 }),
    recordContribution(deps, { riftId: 'r1', idempotencyKey: 'k2', playerId: 'p2', units: 5 }),
    settleCoopRift(deps, 'r1'),
    recordContribution(deps, { riftId: 'r1', idempotencyKey: 'k3', playerId: 'p3', units: 4 }),
  ]);
  const settled = ops[2];
  assert.equal(settled.ok, true);
  assert.equal(settled.settlement.shares.reduce((a, s) => a + s.sharePercent, 0), 100);
  assert.equal(settled.settlement.shares.reduce((a, s) => a + s.xp, 0), 120);
  const acceptedUnits = 2 + [ops[0], ops[1], ops[3]].filter((r) => r.ok).reduce((a, r) => a + r.contribution.units, 0);
  assert.equal(settled.settlement.shares.reduce((a, s) => a + s.units, 0), acceptedUnits);
  assert.deepEqual(ops[3], { ok: false, reason: 'already_settled' });
});
