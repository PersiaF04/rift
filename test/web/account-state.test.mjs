import { test } from "node:test";
import assert from "node:assert/strict";
import { createReplayAccountProvider, newIdempotencyKey, selectAccountProvider } from "../../apps/web/src/account/replay.ts";
import { canConfirmDelete, describeAccountState, nextCancelStep, primaryActionFor } from "../../apps/web/src/account/state.ts";

test("expired sign-in state is an alert with Sign in again as its primary action", async () => {
  const provider = createReplayAccountProvider("expired");
  const state = await provider.load();
  assert.equal(state.kind, "expired");
  assert.equal(primaryActionFor(state), "Sign in again");
  const banner = describeAccountState(state);
  assert.equal(banner.role, "alert");
  assert.match(banner.title, /expired/i);
  assert.equal((await provider.signIn("passkey")).kind, "ready");
});

test("every non-ready state has designed words and a single primary action", async () => {
  for (const scenario of ["loading", "signed_out", "expired", "error", "offline"]) {
    const state = await createReplayAccountProvider(scenario).load();
    assert.notEqual(state.kind, "ready");
    const banner = describeAccountState(state);
    assert.ok(banner.title.length > 0 && banner.body.length > 0);
    assert.ok(primaryActionFor(state).length > 0);
  }
});

test("cancel, export and delete honour client idempotency keys", async () => {
  const provider = createReplayAccountProvider("active");
  const k1 = newIdempotencyKey(), k2 = newIdempotencyKey();
  assert.notEqual(k1, k2);
  assert.equal(await provider.cancelSubscription(k1), await provider.cancelSubscription(k1));
  const exp1 = await provider.requestExport(k1);
  assert.equal(exp1.id, (await provider.requestExport(k1)).id);
  assert.notEqual(exp1.id, (await provider.requestExport(k2)).id);
  const del1 = await provider.requestDeletion(k1);
  assert.equal(del1.id, (await provider.requestDeletion(k1)).id);
  assert.match(del1.tombstoneNotice, /30 days/);
});

test("two-tap cancel, typed DELETE confirmation and provider selection", () => {
  assert.equal(nextCancelStep("idle"), "confirm");
  assert.equal(nextCancelStep("confirm"), "submitted");
  assert.equal(canConfirmDelete(""), false);
  assert.equal(canConfirmDelete("delete"), false);
  assert.equal(canConfirmDelete("DELETE"), true);
  assert.ok(selectAccountProvider({}));
  assert.throws(() => selectAccountProvider({ RIFT_PROVIDERS: "bogus" }), /Unsupported/);
});

test("toFailureState maps rejections to offline or a retryable error", async () => {
  const { toFailureState, describeAccountState, primaryActionFor } = await import("../../apps/web/src/account/state.ts");
  assert.deepEqual(toFailureState(new Error("x"), false), { kind: "offline" });
  assert.deepEqual(toFailureState(new Error("pg: relation accounts_v2 missing"), true), { kind: "error", retryable: true, message: "Something went wrong. Try again." });
  assert.equal(toFailureState("nope", true).retryable, true);
  const fatal = { kind: "error", retryable: false, message: "m" };
  assert.equal(describeAccountState(fatal).action, "Back to sign in");
  assert.equal(describeAccountState(fatal).action, primaryActionFor(fatal));
});
