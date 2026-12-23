import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { afterShare, biggestMomentIndex, formatWeekOf, initialRevealCount, ledgerScreenState, nextRevealCount, panelMotion, shareView } from "../../apps/mobile/src/ledger/reader.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const fast = { sleep: async () => {} };
const panels = [
  { id: "p1", kind: "rift_clear", title: "Desk cleared", narration: "Cleared before midnight." },
  { id: "p2", kind: "rank_up", title: "Rank D", narration: "Trial sealed.", impact: "RANK UP — D" },
  { id: "p3", kind: "house_win", title: "Rota complete", narration: "No missed turns." },
];

test("formatWeekOf renders ISO dates in human-readable form and falls back safely", () => {
  assert.equal(formatWeekOf("2026-12-01"), "Week of Dec 1, 2026");
  assert.equal(formatWeekOf("2026-01-15"), "Week of Jan 15, 2026");
  assert.equal(formatWeekOf("2026-02-30"), "Week of 2026-02-30");
  assert.equal(formatWeekOf("this week"), "Week of this week");
  assert.equal(formatWeekOf(" 2026-12-07 "), "Week of Dec 7, 2026");
});

test("biggestMomentIndex picks impact lettering, then rank_up, then the last panel", () => {
  assert.equal(biggestMomentIndex(panels), 1);
  assert.equal(biggestMomentIndex([{ id: "a", kind: "rift_clear", title: "A", narration: "x" }, { id: "b", kind: "rank_up", title: "B", narration: "y" }]), 1);
  assert.equal(biggestMomentIndex([{ id: "a", kind: "rift_clear", title: "A", narration: "x" }]), 0);
  assert.equal(biggestMomentIndex([]), -1);
});

test("panel-by-panel reveal steps in full motion and shows all panels at rest under reduced motion", () => {
  assert.equal(initialRevealCount(3, false), 1);
  assert.equal(nextRevealCount(1, 3, false), 2);
  assert.equal(nextRevealCount(3, 3, false), 3);
  assert.equal(initialRevealCount(3, true), 3);
  assert.equal(nextRevealCount(1, 3, true), 3);
  assert.equal(panelMotion(false, false).opacity, 0);
  assert.ok(panelMotion(false, false).translateY > 0);
  assert.deepEqual(panelMotion(false, true), { opacity: 1, translateY: 0, duration: 0, easing: panelMotion(false, true).easing });
});

test("ledgerScreenState covers empty first week, generation pending, ready, error and offline", () => {
  assert.deepEqual(ledgerScreenState({ ok: true, value: null }), { kind: "empty" });
  assert.deepEqual(ledgerScreenState({ ok: true, value: { id: "l1", weekOf: "2026-12-01", status: "pending", panels } }), { kind: "error", retryable: true });
  assert.equal(ledgerScreenState({ ok: true, value: { id: "l1", weekOf: "2026-12-01", status: "ready", panels } }).kind, "ready");
  assert.deepEqual(ledgerScreenState({ ok: false, error: { kind: "offline" } }), { kind: "offline" });
  assert.deepEqual(ledgerScreenState({ ok: false, error: { kind: "unavailable" } }), { kind: "error", retryable: true });
});

test("shareView and replay shareLedger reuse the idempotency key and show expiry on success", async () => {
  const provider = createReplayProvider(fast);
  const newKey = createKeyFactory(() => "11111111-1111-4111-8111-111111111111");
  const key = newKey();
  const ledger = await provider.getLedger();
  assert.equal(ledger.ok && ledger.value.panels.length, 3);
  assert.equal((await createReplayProvider({ ...fast, scenario: "empty" }).getLedger()).value, null);
  const first = await provider.shareLedger(ledger.value.id, key);
  const retry = await provider.shareLedger(ledger.value.id, key);
  assert.deepEqual(retry, first);
  const ready = shareView(afterShare(first));
  assert.equal(ready.title, "Share link ready");
  assert.equal(ready.action, "Share");
  assert.match(ready.note, /https:\/\/rift\.app\/ledger\/.*expires/);
  assert.equal(shareView({ kind: "sharing" }).busy, true);
  assert.match(shareView(afterShare({ ok: false, error: { kind: "offline" } })).note, /offline/);
});
