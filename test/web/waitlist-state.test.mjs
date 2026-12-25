import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describeWaitlistState, normalizeEmail, validateEmail } from "../../apps/web/src/waitlist/state.ts";
import { createReplayWaitlistProvider, selectWaitlistProvider, WaitlistError } from "../../apps/web/src/waitlist/replay.ts";

const KEY_1 = "11111111-1111-4111-8111-111111111111";
const KEY_2 = "22222222-2222-4222-8222-222222222222";
const KEY_3 = "33333333-3333-4333-8333-333333333333";

test("globals.css adopts Manhwa System dark/light and rank tokens", () => {
  const css = readFileSync("apps/web/src/app/globals.css", "utf8");
  assert.doesNotMatch(css, /Neutral placeholder tokens/);
  for (const token of ["#090c10", "#111722", "#38e8ff", "#4ea8ba", "--rank-e:", "--rank-s:", "prefers-color-scheme: light", "prefers-color-scheme: dark"]) {
    assert.ok(css.includes(token), `missing token ${token}`);
  }
});

test("email validation normalizes and rejects malformed addresses", () => {
  assert.equal(normalizeEmail("  Hunter@RIFT.example "), "hunter@rift.example");
  assert.equal(validateEmail("hunter@rift.example"), null);
  for (const bad of ["", "   ", "not-an-email", "a@b", "a@b.c", "a b@rift.example"]) {
    assert.ok(validateEmail(bad), `expected error for ${JSON.stringify(bad)}`);
  }
});

test("describeWaitlistState covers every designed state in Keeper voice", () => {
  assert.equal(describeWaitlistState({ kind: "idle" }), null);
  assert.equal(describeWaitlistState({ kind: "submitting", email: "a@rift.example" })?.tag, "[ SYSTEM ]");
  const joined = describeWaitlistState({ kind: "joined", receipt: { id: "wl_42", email: "a@rift.example", position: 42, alreadyJoined: false, joinedAt: "2026-12-21T22:00:00Z" } });
  assert.equal(joined?.tag, "[ REGISTERED ]");
  assert.match(joined?.body ?? "", /#42/);
  const dup = describeWaitlistState({ kind: "joined", receipt: { id: "wl_42", email: "a@rift.example", position: 42, alreadyJoined: true, joinedAt: "2026-12-21T22:00:00Z" } });
  assert.match(dup?.title ?? "", /Already on the waitlist/);
  assert.equal(describeWaitlistState({ kind: "error", message: "Service down", retryable: true })?.action, "Try again");
  assert.equal(describeWaitlistState({ kind: "offline" })?.role, "alert");
});

test("replay waitlist provider enforces idempotency keys, email dedupe and error scenarios", async () => {
  const provider = selectWaitlistProvider({});
  const first = await provider.submit({ email: " Player@Rift.Example ", idempotencyKey: KEY_1 });
  const retry = await provider.submit({ email: "player@rift.example", idempotencyKey: KEY_1 });
  assert.deepEqual(retry, first);
  assert.equal(first.alreadyJoined, false);

  const secondKeySameEmail = await provider.submit({ email: "player@rift.example", idempotencyKey: KEY_2 });
  assert.equal(secondKeySameEmail.position, first.position);
  assert.equal(secondKeySameEmail.alreadyJoined, true);

  const other = await provider.submit({ email: "other@rift.example", idempotencyKey: KEY_3 });
  assert.equal(other.position, first.position + 1);

  await assert.rejects(() => provider.submit({ email: "a@rift.example", idempotencyKey: "not-a-uuid" }), WaitlistError);
  await assert.rejects(() => createReplayWaitlistProvider("offline").submit({ email: "a@rift.example", idempotencyKey: KEY_1 }), (e) => e instanceof WaitlistError && e.code === "offline");
  await assert.rejects(() => createReplayWaitlistProvider("error").submit({ email: "a@rift.example", idempotencyKey: KEY_1 }), (e) => e instanceof WaitlistError && e.code === "unavailable");
  assert.throws(() => selectWaitlistProvider({ RIFT_PROVIDERS: "live" }));
});

test("replay submitDetailed flags same-key retries and rejects a key reused for another email", async () => {
  const provider = createReplayWaitlistProvider();
  const first = await provider.submitDetailed({ email: "Player@rift.example", idempotencyKey: KEY_1 });
  assert.deepEqual(await provider.submitDetailed({ email: " player@rift.example", idempotencyKey: KEY_1 }), { receipt: first.receipt, replayed: true });
  assert.equal(first.replayed, false);
  await assert.rejects(() => provider.submit({ email: "other@rift.example", idempotencyKey: KEY_1 }), (e) => e instanceof WaitlistError && e.code === "key_reused");
});
