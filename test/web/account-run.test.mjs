import { test } from "node:test";
import assert from "node:assert/strict";
import { createReplayAccountProvider } from "../../apps/web/src/account/replay.ts";
import { OFFLINE_INLINE, runAction } from "../../apps/web/src/account/run.ts";
import { GENERIC_FAILURE } from "../../apps/web/src/account/state.ts";

function fakeDeps(online = true) {
  const log = { busy: [], inline: [], replaced: [] };
  return {
    log,
    deps: {
      setBusy: (b) => log.busy.push(b),
      setInlineError: (m) => log.inline.push(m),
      onReplace: (s) => log.replaced.push(s),
      isOnline: () => online,
    },
  };
}

/** A provider whose every call rejects with a message that must never reach the user. */
const throwingProvider = () => {
  const boom = () => Promise.reject(new Error("upstream 500: stack at db.ts:42"));
  return { load: boom, signIn: boom, openBillingPortal: boom, cancelSubscription: boom, requestExport: boom, requestDeletion: boom };
};

test("a failed sign-in stays on the sign-in screen with a generic inline error", async () => {
  const { log, deps } = fakeDeps();
  const client = throwingProvider();
  await runAction(async () => log.replaced.push(await client.signIn("passkey")), deps, "inline");
  assert.deepEqual(log.replaced, [], "the sign-in options are not swapped out");
  assert.deepEqual(log.inline, [null, GENERIC_FAILURE]);
  assert.deepEqual(log.busy, [true, false]);
});

test("a failed export while offline keeps the ready view and says so inline", async () => {
  const { log, deps } = fakeDeps(false);
  await runAction(async () => { await throwingProvider().requestExport("k1"); }, deps, "inline");
  assert.deepEqual(log.replaced, []);
  assert.equal(log.inline.at(-1), OFFLINE_INLINE);
});

test("a failed load replaces the view with a retryable error or offline state", async () => {
  const online = fakeDeps(true);
  await runAction(async () => { await throwingProvider().load(); }, online.deps, "replace");
  assert.deepEqual(online.log.replaced, [{ kind: "error", retryable: true, message: GENERIC_FAILURE }]);
  const offline = fakeDeps(false);
  await runAction(async () => { await throwingProvider().load(); }, offline.deps, "replace");
  assert.deepEqual(offline.log.replaced, [{ kind: "offline" }]);
});

test("a successful call clears the previous inline error and reports no failure", async () => {
  const { log, deps } = fakeDeps();
  const client = createReplayAccountProvider("signed_out");
  await runAction(async () => log.replaced.push(await client.signIn("passkey")), deps, "inline");
  assert.deepEqual(log.inline, [null]);
  assert.equal(log.replaced[0].kind, "ready");
  assert.deepEqual(log.busy, [true, false]);
});
