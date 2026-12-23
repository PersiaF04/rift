import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryBudgetStore, monthKey, reconcile } from '../../services/api/src/limits/index.ts';

test('concurrent reserves across judge, keeper and media never exceed ceiling; denied writes no row', async () => {
  const store = createMemoryBudgetStore();
  const classes = ['judge', 'keeper', 'media', 'judge', 'keeper'];
  const results = await Promise.all(
    classes.map((cls, i) => store.reserve({ reservationId: `act-${i}:${cls}`, playerId: 'p1', month: '2026-12', cls, estCents: 40, ceilingCents: 100 })),
  );
  assert.equal(results.filter((r) => r.ok).length, 2);
  assert.equal(results.filter((r) => !r.ok).length, 3);
  assert.deepEqual(await store.getBudget('p1', '2026-12'), { heldCents: 80, settledCents: 0 });
  assert.equal(await store.getReservation('act-4:keeper'), undefined);
});

test('duplicate reservationId is idempotent and does not double-hold', async () => {
  const store = createMemoryBudgetStore();
  const req = { reservationId: 'act-1:judge', playerId: 'p1', month: '2026-12', cls: 'judge', estCents: 60, ceilingCents: 100 };
  assert.deepEqual(await store.reserve(req), { ok: true, reservationId: 'act-1:judge' });
  assert.deepEqual(await store.reserve(req), { ok: true, reservationId: 'act-1:judge', duplicate: true });
  assert.deepEqual(await store.getBudget('p1', '2026-12'), { heldCents: 60, settledCents: 0 });
});

test('settle is idempotent, records overage, and overshoot blocks next reserve', async () => {
  const store = createMemoryBudgetStore();
  await store.reserve({ reservationId: 'k1:keeper', playerId: 'p1', month: '2026-12', cls: 'keeper', estCents: 50, ceilingCents: 100 });
  const settled = await store.settle('k1:keeper', 85);
  assert.equal(settled.overageCents, 35);
  assert.deepEqual(await store.settle('k1:keeper', 10), settled);
  assert.deepEqual(await store.getBudget('p1', '2026-12'), { heldCents: 0, settledCents: 85 });
  assert.deepEqual(await store.reserve({ reservationId: 'j2:judge', playerId: 'p1', month: '2026-12', cls: 'judge', estCents: 20, ceilingCents: 100 }), { ok: false, reason: 'over_ceiling' });
});

test('reconcile keeps live/ambiguous holds, releases known-unspent holds, and month rollover resets budget', async () => {
  const store = createMemoryBudgetStore();
  const dec = monthKey(new Date('2026-12-31T23:59:00Z'));
  const jan = monthKey(new Date('2027-01-01T00:00:00Z'));
  await store.reserve({ reservationId: 'live:judge', playerId: 'p1', month: dec, cls: 'judge', estCents: 60, ceilingCents: 100 });
  await store.reserve({ reservationId: 'dead:media', playerId: 'p1', month: dec, cls: 'media', estCents: 40, ceilingCents: 100 });
  assert.deepEqual(await reconcile(store, new Set(['dead:media'])), ['dead:media']);
  assert.deepEqual(await store.getBudget('p1', dec), { heldCents: 60, settledCents: 0 });
  assert.deepEqual(await store.reserve({ reservationId: 'jan:judge', playerId: 'p1', month: jan, cls: 'judge', estCents: 100, ceilingCents: 100 }), { ok: true, reservationId: 'jan:judge' });
});
