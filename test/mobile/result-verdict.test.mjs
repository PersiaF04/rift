import { test } from "node:test";
import assert from "node:assert/strict";

import { afterSend, appealView, initialAppeal, judgingLines, verdictLines } from "../../apps/mobile/src/result/verdict.ts";

const rejected = { proofId: "p1", status: "rejected", reason: "Wrong desk.", appealable: true };

test("Judging shows an ETA only when the server returns estimateSeconds", () => {
  assert.deepEqual(judgingLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 12 }), ["The Keeper is checking, about 12 seconds"]);
  assert.deepEqual(judgingLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 1 }), ["The Keeper is checking, about 1 second"]);
  assert.deepEqual(judgingLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 61 }), ["The Keeper is checking, about 2 minutes"]);
  assert.doesNotMatch(judgingLines({ proofId: "p1", status: "pending_verification" }).join(" "), /\d|second|minute/i);
  assert.doesNotMatch(judgingLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 0 }).join(" "), /\d|second|minute/i);
  assert.deepEqual(judgingLines({ proofId: "p1", status: "approved", xpAwarded: 40 }), ["The Keeper has a verdict."]);
});

test("the verdict reads plainly, and a pending proof shows only the server's estimate", () => {
  assert.deepEqual(verdictLines({ proofId: "p1", status: "approved", xpAwarded: 40, rankUp: "D" }), ["Approved, 40 XP", "Rank D reached"]);
  assert.deepEqual(verdictLines(rejected), ["Rejected: Wrong desk."]);
  assert.match(verdictLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 45 })[1], /about 45 seconds$/);
  assert.match(verdictLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 61 })[1], /about 2 minutes$/);
  assert.doesNotMatch(verdictLines({ proofId: "p1", status: "pending_verification" }).join(" "), /second|minute/);
});

test("only a rejection offers Appeal, and an open appeal is its own designed state", () => {
  assert.equal(initialAppeal({ proofId: "p1", status: "approved", xpAwarded: 40 }), null);
  assert.equal(appealView(initialAppeal(rejected)).action, "Appeal");
  assert.deepEqual(initialAppeal({ ...rejected, appealId: "a1" }), { kind: "open", appealId: "a1", already: true });
  assert.equal(appealView(initialAppeal({ ...rejected, appealId: "a1" })).title, "Appeal already open");
});

test("sending is busy, a receipt replaces the button, and a failed send can be retried", () => {
  assert.equal(appealView({ kind: "sending" }).busy, true);
  const open = appealView(afterSend({ ok: true, value: { appealId: "a1", proofId: "p1" } }));
  assert.equal(open.title, "Appeal sent");
  assert.equal(open.action, undefined);
  assert.match(appealView(afterSend({ ok: false, error: { kind: "offline" } })).note, /offline/);
  assert.equal(appealView(afterSend({ ok: false, error: { kind: "unavailable" } })).action, "Try again");
});
