import { test } from "node:test";
import assert from "node:assert/strict";

import { afterAuth, authView, shouldPromptClaim, signInMethods } from "../../apps/mobile/src/auth/flow.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const replay = (scenario = "normal") => createReplayProvider({ scenario, sleep: async () => {} });

test("passkey is primary first, and Apple and Google follow store prominence and wording rules", () => {
  for (const mode of ["sign_in", "claim"]) {
    const [first, apple, google] = signInMethods("ios", mode);
    assert.deepEqual([first.provider, first.variant, apple.provider, google.provider], ["passkey", "primary", "apple", "google"]);
    assert.equal(apple.prominence, "equal");
    assert.equal(google.prominence, "equal");
    assert.equal(apple.variant, google.variant);
    assert.match(apple.label, /^(Sign in|Continue) with Apple$/);
    assert.match(google.label, /^(Sign in|Continue) with Google$/);
  }
  assert.deepEqual(signInMethods("android", "sign_in").map((m) => m.provider), ["passkey", "google"]);
  assert.deepEqual(signInMethods("web", "sign_in").map((m) => m.provider), ["passkey", "apple", "google"]);
});

test("the account claim prompt appears only after an approved clear while anonymous (E1.R4)", () => {
  const anon = { playerId: "anon-1", anonymous: true };
  const claimed = { playerId: "anon-1", anonymous: false, provider: "passkey" };
  const approved = { proofId: "p1", status: "approved", xpAwarded: 40 };
  assert.equal(shouldPromptClaim(approved, anon), true);
  assert.equal(shouldPromptClaim(approved, claimed), false);
  assert.equal(shouldPromptClaim({ proofId: "p1", status: "rejected", reason: "Wrong desk.", appealable: true }, anon), false);
  assert.equal(shouldPromptClaim({ proofId: "p1", status: "pending_verification" }, anon), false);
});

test("designed error states cover cancelled, network, and account exists plus busy and done", () => {
  const cancelled = authView(afterAuth({ ok: false, error: { kind: "cancelled", provider: "passkey" } }), "sign_in");
  assert.match(cancelled.title, /cancelled/i);
  assert.equal(cancelled.retry, undefined);
  const network = authView(afterAuth({ ok: false, error: { kind: "network", provider: "apple" } }), "claim");
  assert.equal(network.retry, "Try again");
  const exists = authView(afterAuth({ ok: false, error: { kind: "account_exists", provider: "google" } }), "claim");
  assert.equal(exists.switchToSignIn, "Sign in instead");
  assert.equal(authView({ kind: "busy", provider: "passkey" }, "sign_in").busy, true);
  assert.match(authView({ kind: "done", session: { playerId: "p1", anonymous: false } }, "claim").title, /saved/i);
});

test("ReplayProvider claims an anonymous account idempotently and replays auth errors", async () => {
  const p = replay("normal");
  assert.equal((await p.getAccount()).value.anonymous, true);
  const first = await p.authenticate({ mode: "claim", provider: "passkey", anonymousPlayerId: "anon-replay" }, "k-claim-1");
  const retry = await p.authenticate({ mode: "claim", provider: "apple" }, "k-claim-1");
  assert.equal(first.ok, true);
  assert.equal(first.value.claimedFromAnonymousId, "anon-replay");
  assert.deepEqual(retry, first);
  assert.equal((await p.getAccount()).value.anonymous, false);
  assert.equal((await replay("cancelled").authenticate({ mode: "sign_in", provider: "apple" }, "k1")).error.kind, "cancelled");
  assert.equal((await replay("offline").authenticate({ mode: "sign_in", provider: "google" }, "k2")).error.kind, "network");
  assert.equal((await replay("account_exists").authenticate({ mode: "claim", provider: "google" }, "k3")).error.kind, "account_exists");
});
