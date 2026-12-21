import { test } from "node:test";
import assert from "node:assert/strict";

import { describeState } from "../../apps/mobile/src/states/screenState.ts";
import { deepLinkFor } from "../../apps/mobile/src/notifications/deepLinks.ts";
import {
  inboxCopy,
  inboxItemTarget,
  inboxRowLabel,
  selectDefaultItem,
  unreadCount,
} from "../../apps/mobile/src/notifications/inbox.ts";

const items = [
  { eventId: "e1", kind: "proof_judged", title: "Proof sealed", body: "Kitchen sink verified.", deepLink: deepLinkFor({ kind: "proof_judged", proofId: "p-9" }), createdAt: "2026-12-21T09:00:00Z", read: true },
  { eventId: "e2", kind: "ledger_ready", title: "Weekly Ledger ready", body: "Week 51 is in.", deepLink: deepLinkFor({ kind: "ledger_ready", ledgerId: "2026-W51" }), createdAt: "2026-12-21T10:00:00Z", read: false },
];

test("S21 inbox copy defines All clear, loading with words, retryable error and cached offline", () => {
  assert.equal(describeState({ kind: "empty" }, inboxCopy).title, "All clear");
  assert.equal(describeState({ kind: "loading" }, inboxCopy).title, "Loading your inbox");
  assert.equal(describeState({ kind: "error", retryable: true }, inboxCopy).action, "Try again");
  assert.match(describeState({ kind: "offline" }, inboxCopy).body, /cached/i);
});

test("inbox selects the first unread item, counts unread and resolves exact deep links", () => {
  assert.equal(unreadCount(items), 1);
  assert.equal(selectDefaultItem(items), "e2");
  assert.equal(selectDefaultItem([items[0]]), "e1");
  assert.equal(selectDefaultItem([]), null);
  assert.deepEqual(inboxItemTarget(items[0]), { kind: "proof_judged", proofId: "p-9" });
  assert.deepEqual(inboxItemTarget(items[1]), { kind: "ledger_ready", ledgerId: "2026-W51" });
  assert.equal(inboxItemTarget({ ...items[0], deepLink: "https://evil.example/proof/1" }), null);
});

test("inboxRowLabel spells out kind, title, body and read state for screen readers", () => {
  assert.match(inboxRowLabel(items[0]), /Proof verdicts.*Proof sealed.*Read/);
  assert.match(inboxRowLabel(items[1]), /Weekly Ledger.*Weekly Ledger ready.*Unread/);
});
