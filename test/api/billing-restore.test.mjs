import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BillingError, createFakeBillingProvider, createMemorySubscriptionStore, restorePurchases, selectBillingProvider,
} from '../../services/api/src/billing/index.ts';

const NOW = 10_000;
const purchase = (o = {}) => ({
  eventId: 'apple-1', provider: 'storekit', originalTransactionId: 'otx-1',
  kind: 'purchased', occurredAt: 5000, currentPeriodEnd: 50_000, ...o,
});
const REQ = { provider: 'storekit', receipt: 'r1' };

function setup(table = { 'storekit:r1': purchase() }) {
  const inner = createMemorySubscriptionStore();
  const probe = { inTx: false, verifiedInTx: false };
  const store = { tx: async (fn, opts) => { probe.inTx = true; try { return await inner.tx(fn, opts); } finally { probe.inTx = false; } } };
  const fake = createFakeBillingProvider(table);
  const provider = { mode: fake.mode, calls: fake.calls, verifyReceipt: (r) => { if (probe.inTx) probe.verifiedInTx = true; return fake.verifyReceipt(r); } };
  return { deps: { store, now: () => NOW, provider }, probe, inner };
}

test('fake mode: restore verifies outside the transaction and grants the entitlement', async () => {
  const { deps, probe, inner } = setup();
  const res = await restorePurchases(deps, 'p1', REQ);
  assert.equal(res.status, 'applied');
  assert.equal(res.entitlement.tier, 'paid');
  assert.equal(res.entitlement.provider, 'storekit');
  assert.equal(probe.verifiedInTx, false);
  assert.equal(inner.lastIsolation, 'READ COMMITTED');
  assert.deepEqual(deps.provider.calls, [REQ]);
  assert.equal((await restorePurchases(deps, 'p1', REQ)).status, 'duplicate');
});

test('restoring a receipt owned by another account is a clear conflict and grants nothing', async () => {
  const { deps } = setup();
  await restorePurchases(deps, 'p1', REQ);
  await assert.rejects(restorePurchases(deps, 'p2', REQ), (err) => {
    assert.ok(err instanceof BillingError);
    assert.equal(err.code, 'receipt_owned_by_another_player');
    assert.match(err.message, /already linked to another RIFT account/);
    return true;
  });
  assert.equal((await restorePurchases(deps, 'p1', REQ)).entitlement.tier, 'paid');
});

test('concurrent restores of one receipt by two accounts leave exactly one owner', async () => {
  const { deps } = setup();
  const settled = await Promise.allSettled([restorePurchases(deps, 'p1', REQ), restorePurchases(deps, 'p2', REQ)]);
  assert.deepEqual(settled.map((s) => s.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(settled.find((s) => s.status === 'rejected').reason.code, 'receipt_owned_by_another_player');
});

test('unknown, empty or cross-provider receipts are rejected before touching the store', async () => {
  const { deps, inner } = setup({ 'storekit:r1': purchase({ provider: 'play_billing' }) });
  for (const [player, req] of [['p1', REQ], ['p1', { provider: 'storekit', receipt: 'nope' }], ['p1', { provider: 'storekit', receipt: '' }], ['', REQ]]) {
    await assert.rejects(restorePurchases(deps, player, req), (e) => e.code === 'invalid_receipt');
  }
  assert.equal(inner.lastIsolation, null);
});

test('replay mode (RIFT_PROVIDERS=replay, the default) restores deterministic fixtures', async () => {
  assert.equal(selectBillingProvider(undefined, () => NOW).mode, 'replay');
  assert.throws(() => selectBillingProvider('live', () => NOW), /Unknown RIFT_PROVIDERS "live"/);
  const deps = { store: createMemorySubscriptionStore(), now: () => NOW, provider: selectBillingProvider('replay', () => NOW) };
  const active = await restorePurchases(deps, 'p1', { provider: 'play_billing', receipt: 'replay-active' });
  assert.equal(active.entitlement.tier, 'paid');
  const grace = await restorePurchases(deps, 'p2', { provider: 'storekit', receipt: 'replay-grace' });
  assert.equal(grace.entitlement.inGracePeriod, true);
  const expired = await restorePurchases(deps, 'p3', { provider: 'stripe', receipt: 'replay-expired' });
  assert.equal(expired.entitlement.tier, 'free');
  await assert.rejects(restorePurchases(deps, 'p4', { provider: 'play_billing', receipt: 'replay-active' }), (e) => e.code === 'receipt_owned_by_another_player');
  await assert.rejects(restorePurchases(deps, 'p4', { provider: 'storekit', receipt: 'unknown' }), (e) => e.code === 'invalid_receipt');
});

test('restorePurchases does not re-grant a refunded receipt', async () => {
  const { deps } = setup({
    'storekit:buy': purchase({ eventId: 'e1', kind: 'purchased', occurredAt: 5000 }),
    'storekit:refund': purchase({ eventId: 'e2', kind: 'revoked', occurredAt: 6000 }),
    'storekit:restore': purchase({ eventId: 'e3', kind: 'restored', occurredAt: 7000, currentPeriodEnd: 90_000 }),
  });
  await restorePurchases(deps, 'p1', { provider: 'storekit', receipt: 'buy' });
  const revoked = await restorePurchases(deps, 'p1', { provider: 'storekit', receipt: 'refund' });
  assert.equal(revoked.entitlement.tier, 'free');
  assert.equal(revoked.entitlement.state, 'revoked');
  const stale = await restorePurchases(deps, 'p1', { provider: 'storekit', receipt: 'restore' });
  assert.equal(stale.status, 'stale');
  assert.equal(stale.entitlement.tier, 'free');
  assert.equal(stale.entitlement.state, 'revoked');
});
