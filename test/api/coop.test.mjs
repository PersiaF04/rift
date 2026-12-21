import test from 'node:test';
import assert from 'node:assert/strict';
import { COOP_CONTRIBUTION_ISOLATION, computeShares, createCoopRift, recordContribution } from '../../services/api/src/modules/social/coop.ts';

function createMemoryCoopStore() {
  const rifts = new Map(), riftsByKey = new Map(), contribs = [], byKey = new Map(), savedShares = new Map();
  const outbox = [], isolations = [];
  let tail = Promise.resolve();
  return {
    outbox, isolations, savedShares,
    async create(rift) {
      const existing = riftsByKey.get(rift.idempotencyKey);
      if (existing) return { ...existing };
      const copy = { ...rift }; rifts.set(rift.id, copy); riftsByKey.set(rift.idempotencyKey, copy); return { ...copy };
    },
    tx(isolation, fn) {
      isolations.push(isolation);
      const run = tail.then(() => fn({
        async lockRift(id) { await Promise.resolve(); const r = rifts.get(id); return r ? { ...r } : null; },
        async findContributionByKey(k) { const c = byKey.get(k); return c ? { ...c } : null; },
        async listContributions(id) { await Promise.resolve(); return contribs.filter((c) => c.riftId === id).map((c) => ({ ...c })); },
        async insertContribution(c) {
          if (byKey.has(c.idempotencyKey)) throw new Error('unique violation: coop_contributions');
          const copy = { ...c }; contribs.push(copy); byKey.set(c.idempotencyKey, copy);
        },
        async completeRift(id, shares, completedAt) {
          const r = rifts.get(id); r.status = 'completed'; r.completedAt = completedAt; savedShares.set(id, shares); return { ...r };
        },
        async enqueueOutbox(event) { outbox.push(event); },
      }));
      tail = run.then(() => {}, () => {});
      return run;
    },
  };
}

test('computeShares always sums to 100% and totalXp across uneven and repeated contributions', () => {
  assert.deepEqual(computeShares([], 100), []);
  for (const [entries, xp] of [
    [[{ playerId: 'a', units: 1 }, { playerId: 'b', units: 1 }, { playerId: 'c', units: 1 }], 100],
    [Array.from({ length: 7 }, (_, i) => ({ playerId: `p${i}`, units: 1 })), 100],
    [[{ playerId: 'a', units: 20 }, { playerId: 'b', units: 50 }, { playerId: 'a', units: 30 }], 250],
    [[{ playerId: 'a', units: 1 }, { playerId: 'b', units: 2 }, { playerId: 'c', units: 97 }], 333],
  ]) {
    const shares = computeShares(entries, xp);
    assert.equal(shares.reduce((s, x) => s + x.sharePct, 0), 100);
    assert.equal(shares.reduce((s, x) => s + x.xpAwarded, 0), xp);
  }
});

test('createCoopRift is idempotent and validates inputs', async () => {
  const deps = { store: createMemoryCoopStore(), now: () => 1000 };
  const input = { householdId: 'h1', title: 'Deep clean', targetUnits: 100, totalXp: 300, idempotencyKey: 'c1' };
  const first = await createCoopRift(deps, input);
  assert.equal((await createCoopRift(deps, input)).id, first.id);
  await assert.rejects(createCoopRift(deps, { ...input, targetUnits: 0, idempotencyKey: 'c2' }), /integer >= 1/);
  await assert.rejects(createCoopRift(deps, { ...input, totalXp: -5, idempotencyKey: 'c3' }), /integer >= 0/);
});

test('coop race: concurrent contributions serialize at SERIALIZABLE, complete once, and shares sum to 100%', async () => {
  const store = createMemoryCoopStore(), deps = { store, now: () => 2000 };
  const rift = await createCoopRift(deps, { householdId: 'h1', title: 'Kitchen deep clean', targetUnits: 100, totalXp: 300, idempotencyKey: 'k-rift' });
  const settled = await Promise.allSettled([1, 2, 3, 4, 5].map((i) =>
    recordContribution(deps, { riftId: rift.id, playerId: `p${i}`, units: 60, idempotencyKey: `k-${i}` }),
  ));
  const ok = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  assert.equal(ok.length, 2);
  assert.equal(settled.filter((r) => r.status === 'rejected').length, 3);
  assert.equal(ok.filter((r) => r.completedNow).length, 1);
  assert.equal(store.outbox.length, 1);
  assert.equal(store.outbox[0].type, 'coop.completed');
  assert.ok(store.isolations.every((iso) => iso === COOP_CONTRIBUTION_ISOLATION));
  const finalShares = store.savedShares.get(rift.id);
  assert.equal(finalShares.reduce((s, x) => s + x.sharePct, 0), 100);
  assert.equal(finalShares.reduce((s, x) => s + x.xpAwarded, 0), 300);
});

test('coop race: concurrent retries with the same idempotencyKey apply once', async () => {
  const store = createMemoryCoopStore(), deps = { store, now: () => 3000 };
  const rift = await createCoopRift(deps, { householdId: 'h1', title: 'Bath deep clean', targetUnits: 100, totalXp: 200, idempotencyKey: 'k-dup-rift' });
  const res = await Promise.all([1, 2, 3, 4, 5].map(() => recordContribution(deps, { riftId: rift.id, playerId: 'p1', units: 40, idempotencyKey: 'same-key' })));
  assert.equal(res.filter((r) => !r.deduped).length, 1);
  assert.equal(res.filter((r) => r.deduped).length, 4);
  assert.equal(res[0].shares[0].units, 40);
  assert.equal(res[0].shares[0].sharePct, 100);
  await assert.rejects(recordContribution(deps, { riftId: rift.id, playerId: 'p1', units: 50, idempotencyKey: 'same-key' }), /idempotency key conflict/);
});
