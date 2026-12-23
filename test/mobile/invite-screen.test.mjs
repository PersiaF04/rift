import { test } from "node:test";
import assert from "node:assert/strict";

import { inviteView, joinOutcome, rotateOutcome, safeQr } from "../../apps/mobile/src/house/inviteView.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { recordings } from "../../apps/mobile/src/providers/replay/recordings.ts";

const fast = () => Promise.resolve();

test("empty state renders join form with deep-link prefill and joins household", async () => {
  const p = createReplayProvider({ scenario: "empty", sleep: fast });
  assert.equal((await p.getHousehold()).value, null);
  const code = recordings.household.invite.code;
  const view = inviteView({ kind: "empty" }, `rift://invite?code=${code.toLowerCase()}`);
  assert.deepEqual({ kind: view.kind, hasHouse: view.hasHouse, qr: view.qr, code: view.code }, { kind: "form", hasHouse: false, qr: null, code });
  const out = joinOutcome(await p.joinHousehold(view.code, "k-empty-join"));
  assert.equal(out.navigate, true);
  assert.equal(out.clearKey, true);
  assert.equal(out.state?.kind, "ready");
  assert.match(out.status, /Joined/);
});

test("ready state encodes QR, rotates expired invite and falls back on oversized codes", async () => {
  const ready = inviteView({ kind: "ready", data: recordings.household }, "");
  assert.equal(ready.qr?.matrix?.length, 25);
  assert.equal(ready.code, recordings.household.invite.code);
  const big = safeQr({ code: "RIFT-12345678901234567890", expiresAt: "2026-12-28T00:00:00Z", expired: false });
  assert.deepEqual({ expired: big.expired, matrix: big.matrix }, { expired: false, matrix: null });
  const expired = { ...recordings, household: { ...recordings.household, invite: { ...recordings.household.invite, expired: true } } };
  assert.equal(inviteView({ kind: "ready", data: expired.household }, "").qr?.expired, true);
  const rot = rotateOutcome(await createReplayProvider({ recordings: expired, sleep: fast }).rotateInvite("k-rot"));
  assert.equal(rot.clearKey, true);
  assert.match(rot.status, /New invite RIFT-/);
});

test("join/rotate outcomes keep key on transient errors and loading/error/offline use StateView", () => {
  for (const state of [{ kind: "loading" }, { kind: "offline" }, { kind: "error", retryable: true }]) assert.equal(inviteView(state, "").kind, "state");
  assert.equal(joinOutcome({ ok: false, error: { kind: "offline" } }).clearKey, false);
  const inv = joinOutcome({ ok: false, error: { kind: "invalid", message: "Check the invite code." } });
  assert.deepEqual({ status: inv.status, clearKey: inv.clearKey, navigate: inv.navigate }, { status: "Check the invite code.", clearKey: true, navigate: false });
  assert.equal(rotateOutcome({ ok: false, error: { kind: "offline" } }).clearKey, false);
});

test("InviteScreen frames the share QR and the join form in SystemPanels with one primary action", async () => {
  const { readFileSync } = await import("node:fs");
  const screen = readFileSync("apps/mobile/src/screens/InviteScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.match(screen, /<SystemPanel kicker=\{t\('invite\.shareKicker'\)\} title=\{t\('invite\.shareTitle'\)\}>/);
  assert.match(screen, /<SystemPanel kicker=\{t\('invite\.joinKicker'\)\} title=\{t\('invite\.heading'\)\} accent=\{!view\.qr\}>/);
  assert.match(en, /'invite\.shareKicker':\s*'HOUSEHOLD \/\/ INVITE'/);
  assert.match(en, /'invite\.joinKicker':\s*'KEEPER \/\/ JOIN'/);
  assert.equal(screen.match(/<Button label=/g)?.length, 2, "join is the only primary; create-new is secondary");
  assert.match(screen, /<Button label=\{t\('invite\.createNew'\)\} variant="secondary"/);
  assert.match(screen, /<View accessibilityLiveRegion="polite" style=\{\[styles\.strip\b/);
  assert.doesNotMatch(screen, /S15 \/\//, "no internal screen codes in the UI");
});
