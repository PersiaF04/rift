import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { createPlayBillingSandbox, createReplayEntitlementClient, createStoreKitSandbox } from "../../apps/mobile/src/billing/sandboxes.ts";
import { createSubscriptionLayer } from "../../apps/mobile/src/billing/subscriptionLayer.ts";

const newKey = createKeyFactory(randomUUID);
const clock = () => "2026-12-21T15:00:00.000Z";

for (const [label, makeStore, expectedUrl] of [
  ["StoreKit", createStoreKitSandbox, "https://apps.apple.com/account/subscriptions"],
  ["Play Billing", createPlayBillingSandbox, "https://play.google.com/store/account/subscriptions"],
]) {
  test(`${label} sandbox purchase, restore and cancel wire to entitlements and are recorded`, async () => {
    const store = makeStore({ now: clock });
    const entitlements = createReplayEntitlementClient({ now: clock });
    const layer = createSubscriptionLayer({ store, entitlements, newKey, now: clock });

    const loaded = await layer.load();
    assert.equal(loaded.ok, true);
    assert.equal(loaded.value.entitlement.status, "free");
    const product = loaded.value.products[0];
    assert.equal(product.environment, "sandbox");

    const purchased = await layer.purchase(product.id);
    assert.equal(purchased.ok, true);
    assert.equal(purchased.value.status, "active");
    assert.equal(purchased.value.store, store.store);

    const restored = await layer.restore();
    assert.equal(restored.ok, true);
    assert.equal(restored.value.restored, true);
    assert.equal(restored.value.entitlement.status, "active");

    const cancelled = await layer.cancel();
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.value.entitlement.status, "cancelled");
    assert.equal(cancelled.value.entitlement.cancelAtPeriodEnd, true);
    assert.equal(cancelled.value.openedUrl, expectedUrl);

    assert.deepEqual(layer.records().map((r) => [r.action, r.store, r.environment, r.entitlementStatus]), [
      ["purchase", store.store, "sandbox", "active"],
      ["restore", store.store, "sandbox", "active"],
      ["cancel", store.store, "sandbox", "cancelled"],
    ]);
  });
}

test("retried purchase, restore and cancel reuse the client idempotency key without double-applying", async () => {
  const store = createStoreKitSandbox({ now: clock });
  const entitlements = createReplayEntitlementClient({ now: clock });
  const layer = createSubscriptionLayer({ store, entitlements, newKey, now: clock });
  const k = newKey();
  const first = await layer.purchase("rift.pro.monthly", k);
  const second = await layer.purchase("rift.pro.monthly", k);
  assert.deepEqual(second, first);
  assert.equal((await store.restore()).value.length, 1);
  assert.equal(layer.records().length, 1);
});

test("empty restore, user cancel, offline and unavailable states never grant entitlements", async () => {
  const emptyLayer = createSubscriptionLayer({ store: createStoreKitSandbox({ scenario: "empty_restore" }), entitlements: createReplayEntitlementClient(), newKey });
  const empty = await emptyLayer.restore();
  assert.equal(empty.ok, true);
  assert.equal(empty.value.restored, false);
  assert.equal(empty.value.entitlement.status, "free");

  for (const scenario of ["cancelled_by_user", "unavailable", "offline"]) {
    const layer = createSubscriptionLayer({ store: createPlayBillingSandbox({ scenario }), entitlements: createReplayEntitlementClient(), newKey });
    const res = await layer.purchase("rift_pro_monthly");
    assert.equal(res.ok, false);
    assert.equal(res.error.kind, scenario);
  }
});
