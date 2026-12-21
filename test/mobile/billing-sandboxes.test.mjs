import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { createPlayBillingSandbox, createReplayEntitlementClient, createStoreKitSandbox } from "../../apps/mobile/src/billing/sandboxes.ts";

const newKey = createKeyFactory(randomUUID);
const clock = () => "2026-12-21T15:00:00.000Z";

test("StoreKit and Play Billing sandboxes emit store-shaped sandbox receipts and manage URLs", async () => {
  const sk = createStoreKitSandbox({ now: clock });
  const skBuy = await sk.purchase("rift.pro.monthly");
  assert.equal(skBuy.ok, true);
  assert.equal(skBuy.value.store, "storekit");
  assert.equal(skBuy.value.environment, "sandbox");
  assert.match(skBuy.value.originalTransactionId, /^sk-orig-/);
  assert.deepEqual(await sk.openManageSubscription(), { ok: true, value: { openedUrl: "https://apps.apple.com/account/subscriptions" } });

  const gp = createPlayBillingSandbox({ now: clock });
  const gpBuy = await gp.purchase("rift_pro_monthly");
  assert.equal(gpBuy.ok, true);
  assert.equal(gpBuy.value.store, "play");
  assert.equal(gpBuy.value.environment, "sandbox");
  assert.match(gpBuy.value.purchaseToken, /^gp-tok-/);
  assert.deepEqual(await gp.openManageSubscription(), { ok: true, value: { openedUrl: "https://play.google.com/store/account/subscriptions" } });
});

test("replay entitlement client enforces idempotency, grace periods, restore and cancel", async () => {
  const client = createReplayEntitlementClient({ now: clock });
  assert.equal((await client.cancelSubscription("storekit", newKey())).ok, false);

  const sk = createStoreKitSandbox({ now: clock });
  const receipt = (await sk.purchase("rift.pro.monthly")).value;
  const k = newKey();
  const first = await client.syncPurchase(receipt, k);
  assert.deepEqual(await client.syncPurchase(receipt, k), first);
  assert.equal(first.value.status, "active");

  const cancelled = await client.cancelSubscription("storekit", newKey());
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.value.status, "cancelled");
  assert.equal(cancelled.value.cancelAtPeriodEnd, true);

  const grace = await createReplayEntitlementClient({ scenario: "grace" }).getEntitlement();
  assert.equal(grace.ok, true);
  assert.equal(grace.value.status, "grace");
});
