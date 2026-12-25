import { test } from "node:test";
import assert from "node:assert/strict";

import { routeForTarget } from "../../apps/mobile/src/notifications/deepLinks.ts";
import {
  inboxRowLabel, kindLabel, resolveSelection, rowAction, selectDefaultItem, unreadCount, unreadSummary,
} from "../../apps/mobile/src/notifications/inbox.ts";

const items = [
  { id: "e1", kind: "proof_judged", title: "Proof sealed", body: "Kitchen sink verified", createdAt: "2026-12-21T09:00:00Z", read: true, target: { kind: "proof_judged", proofId: "p-9" } },
  { id: "e2", kind: "ledger_ready", title: "Weekly Ledger ready", body: "Week 51 is in", createdAt: "2026-12-21T10:00:00Z", read: false, target: { kind: "ledger_ready", ledgerId: "2026-W51" } },
];

test("S21 inbox selects the first unread item, counts unread and opens the exact target", () => {
  assert.equal(unreadCount(items), 1);
  assert.equal(unreadCount([items[0]]), 0);
  assert.equal(selectDefaultItem(items), "e2");
  assert.equal(selectDefaultItem([items[0]]), "e1");
  assert.equal(selectDefaultItem([]), null);
  assert.deepEqual(routeForTarget(items[1].target), { name: "Ledger", params: { ledgerId: "2026-W51" } });
});

test("S21 inbox keeps a present selection and falls back when the item is gone", () => {
  assert.equal(resolveSelection(items, "e1"), "e1");
  assert.equal(resolveSelection(items, "gone"), "e2");
  assert.equal(resolveSelection(items, null), "e2");
  assert.equal(resolveSelection([], "e1"), null);
});

test("every notice row carries one action that opens its own target", () => {
  assert.deepEqual(rowAction(items[0]), { label: "Open", name: "Result", params: { proofId: "p-9" } });
  assert.deepEqual(rowAction(items[1]), { label: "Open", name: "Ledger", params: { ledgerId: "2026-W51" } });
});

test("inboxRowLabel spells out kind, title, body, read and selected state for screen readers", () => {
  assert.equal(kindLabel("ledger_ready"), "Ledger ready");
  assert.equal(inboxRowLabel(items[0], false), "Proof judged. Proof sealed. Kitchen sink verified");
  assert.equal(inboxRowLabel(items[1], true), "Ledger ready. Weekly Ledger ready. Week 51 is in. Unread. Selected");
  assert.equal(unreadSummary(items), "1 unread");
  assert.equal(unreadSummary([items[0]]), "All read");
});
