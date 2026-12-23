import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { afterCancel, canCancel, cancelView, dismissCancel, entitlementSummary, tapCancel } from "../../apps/mobile/src/billing/cancelFlow.ts";
import { createReplayEntitlementClient, createStoreKitSandbox } from "../../apps/mobile/src/billing/sandboxes.ts";
import { createSubscriptionLayer } from "../../apps/mobile/src/billing/subscriptionLayer.ts";

const newKey = createKeyFactory(randomUUID);

test("cancel takes exactly two taps from idle to recorded cancellation", async () => {
  const layer = createSubscriptionLayer({ store: createStoreKitSandbox(), entitlements: createReplayEntitlementClient(), newKey });
  await layer.purchase("rift.pro.monthly");

  // Tap 1: enter confirmation step
  const confirming = tapCancel({ kind: "idle" });
  assert.equal(confirming.kind, "confirming");
  assert.equal(cancelView(confirming).primaryLabel, "Confirm cancellation");

  // Backing out returns to idle without cancelling
  assert.deepEqual(dismissCancel(confirming), { kind: "idle" });

  // Tap 2: confirm and record cancellation
  const result = await layer.cancel(newKey());
  const done = afterCancel(result);
  assert.equal(done.kind, "cancelled");
  assert.equal(cancelView(done).title, "Subscription cancelled");
  assert.equal(layer.records().at(-1).action, "cancel");
});

test("failed cancel offers retry copy for offline and unavailable errors", () => {
  const offline = afterCancel({ ok: false, error: { kind: "offline" } });
  assert.match(cancelView(offline).note, /offline/i);
  assert.equal(cancelView(offline).primaryLabel, "Try cancelling again");

  const down = afterCancel({ ok: false, error: { kind: "unavailable" } });
  assert.match(cancelView(down).note, /couldn't reach the store/i);
});

test("canCancel and entitlementSummary cover every entitlement status plainly", () => {
  const base = { store: "play", productId: "rift_pro_monthly", renewsAt: null, graceUntil: "2026-12-28T00:00:00Z", cancelAtPeriodEnd: false, manageUrl: null };
  for (const status of ["active", "trial", "grace"]) assert.equal(canCancel({ ...base, status }), true);
  for (const status of ["free", "cancelled", "expired"]) assert.equal(canCancel({ ...base, status }), false);
  for (const status of ["free", "trial", "active", "grace", "cancelled", "expired"]) {
    assert.ok(entitlementSummary({ ...base, status }).length > 10, status);
  }
  assert.match(entitlementSummary({ ...base, status: "grace" }), /2026-12-28/);
});

test("entitlementSummary names the store an active plan renews through", () => {
  const base = { status: "active", productId: "rift_pro_monthly", renewsAt: null, graceUntil: null, cancelAtPeriodEnd: false, manageUrl: null };
  assert.equal(entitlementSummary({ ...base, store: "storekit" }), "RIFT Pro active via App Store.");
  assert.equal(entitlementSummary({ ...base, store: "play" }), "RIFT Pro active via Google Play.");
  assert.equal(entitlementSummary({ ...base, store: "stripe" }), "RIFT Pro active via web.");
  assert.equal(entitlementSummary({ ...base, store: null }), "RIFT Pro active.");
  assert.equal(entitlementSummary({ ...base, status: "grace", store: "play" }), "Payment grace period. Update billing in your store.");
});
