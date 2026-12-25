import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import { afterSend, appealView, appealViewOf, initialAppeal, judgingLoading, nextAfterVerdict, opensInbox, resolveProofId, resultProofId, resultTitle, verdictLines, verdictView } from "../../apps/mobile/src/result/verdict.ts";
import { proofSealSpec } from "../../apps/mobile/src/moments/specs.ts";
import { appealStatusLine, inboxLines, topAppealProofId } from "../../apps/mobile/src/result/inbox.ts";

const rejected = { proofId: "p1", status: "rejected", reason: "Wrong desk.", appealable: true };

test("the verdict reads plainly, and a pending proof shows only the server's estimate", () => {
  assert.deepEqual(verdictLines({ proofId: "p1", status: "approved", xpAwarded: 40, rankUp: "D" }), ["Approved, 40 XP", "Rank D reached"]);
  assert.deepEqual(verdictLines(rejected), ["Rejected: Wrong desk."]);
  assert.match(verdictLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 45 })[1], /about 45 seconds$/);
  assert.match(verdictLines({ proofId: "p1", status: "pending_verification", estimateSeconds: 61 })[1], /about 2 minutes$/);
  assert.doesNotMatch(verdictLines({ proofId: "p1", status: "pending_verification" }).join(" "), /second|minute/);
});

test("verdictView separates kicker, headline, XP, rank-up and detail for Result hierarchy", () => {
  assert.deepEqual(verdictView({ proofId: "p1", status: "approved", xpAwarded: 40, rankUp: "D" }),
    { kicker: "VERDICT // APPROVED", headline: "+40 XP", detail: "Rank D reached", tone: "action", xpAwarded: 40, rankUp: "D" });
  assert.deepEqual(verdictView(rejected),
    { kicker: "VERDICT // REJECTED", headline: "Not approved", detail: "Wrong desk.", tone: "danger" });
  assert.equal(verdictView({ proofId: "p1", status: "pending_verification" }).tone, "muted");
});

test("judging copy shows an ETA only when the server returns estimateSeconds", () => {
  assert.equal(judgingLoading(), "The Keeper is checking");
  assert.equal(judgingLoading({ proofId: "p1", status: "pending_verification" }), "The Keeper is checking");
  assert.equal(judgingLoading({ proofId: "p1", status: "pending_verification", estimateSeconds: 0 }), "The Keeper is checking");
  assert.equal(judgingLoading({ proofId: "p1", status: "pending_verification", estimateSeconds: 1 }), "The Keeper is checking, about 1 second");
  assert.equal(judgingLoading({ proofId: "p1", status: "pending_verification", estimateSeconds: 30 }), "The Keeper is checking, about 30 seconds");
  assert.equal(judgingLoading({ proofId: "p1", status: "pending_verification", estimateSeconds: 61 }), "The Keeper is checking, about 2 minutes");
  assert.equal(judgingLoading({ proofId: "p1", status: "approved", xpAwarded: 40 }), "The Keeper is checking");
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

test("Continue goes to RankUp only on an approved rank-up, otherwise Home; proofId falls back to replay", () => {
  assert.equal(nextAfterVerdict({ proofId: "p1", status: "approved", xpAwarded: 40, rankUp: "D" }), "RankUp");
  assert.equal(nextAfterVerdict({ proofId: "p1", status: "approved", xpAwarded: 40 }), "Home");
  assert.equal(nextAfterVerdict(rejected), "Home");
  assert.equal(nextAfterVerdict({ proofId: "p1", status: "pending_verification" }), "Home");
  assert.equal(resolveProofId("proof-9"), "proof-9");
  assert.equal(resolveProofId(["proof-9", "proof-10"]), "proof-9");
  assert.equal(resolveProofId("  "), resultProofId);
  assert.equal(resolveProofId(undefined), resultProofId);
});

test("the Seal moment comes only from moments/ProofSeal; the old result/ SealStamp is gone", () => {
  const result = readFileSync("apps/mobile/src/screens/ResultScreen.tsx", "utf8");
  const seal = readFileSync("apps/mobile/src/moments/ProofSeal.tsx", "utf8");
  assert.match(result, /<ProofSeal status=\{data\.status\}/);
  assert.doesNotMatch(result, /SealStamp|result\/seal/);
  assert.match(seal, /const approved = status === 'approved'/);
  assert.match(seal, /if \(!approved\) return null/);
  assert.match(seal, /proofSealSpec\(xpAwarded, reducedMotion\)/);
  for (const gone of ["SealStamp.tsx", "seal.ts"]) assert.equal(existsSync(`apps/mobile/src/result/${gone}`), false, gone);
});

test("S21 inbox lines spell out open, overturned and upheld appeal outcomes plainly", () => {
  const lines = inboxLines([
    { appealId: "a1", proofId: "p1", riftTitle: "Clear the desk", status: "open", updatedAt: "2026-12-05T10:00:00Z" },
    { appealId: "a2", proofId: "p2", riftTitle: "Empty the sink", status: "overturned", xpAwarded: 60, reason: "Same sink.", updatedAt: "2026-12-05T10:15:00Z" },
    { appealId: "a3", proofId: "p3", riftTitle: "Clear the floor", status: "upheld", reason: "Still cluttered.", updatedAt: "2026-12-05T11:00:00Z" },
  ]);
  assert.deepEqual(lines, [
    "Clear the desk: Appeal open, waiting for review",
    "Empty the sink: Appeal overturned, +60 XP — Same sink.",
    "Clear the floor: Appeal upheld — Still cluttered.",
  ]);
  assert.equal(appealStatusLine({ appealId: "a4", proofId: "p4", riftTitle: "Bins", status: "upheld", updatedAt: "2026-12-05T11:00:00Z" }), "Bins: Appeal upheld");
  assert.equal(topAppealProofId([{ appealId: "a1", proofId: "p1", riftTitle: "Desk", status: "open", updatedAt: "2026-12-05T10:00:00Z" }]), "p1");
  assert.equal(topAppealProofId([]), undefined);
});

test("proofSealSpec keeps +N XP on the resting frame for both full and reduced motion", () => {
  const full = proofSealSpec(40, false);
  const reduced = proofSealSpec(40, true);
  assert.equal(full.frames.at(-1).impactText, "+40 XP");
  assert.equal(reduced.frames.at(-1).impactText, "+40 XP");
});

test("ResultScreen uses an in-world kicker and elevates Appeal to primary when actionable", () => {
  const result = readFileSync("apps/mobile/src/screens/ResultScreen.tsx", "utf8");
  assert.match(result, /kicker=\{t\('result\.kicker'\)\}/);
  assert.doesNotMatch(result, /\/\/ SYSTEM/);
  assert.match(result, /appealPrimary\s*\?\s*<GhostButton/);
});

test("the S8 title follows the verdict", () => {
  assert.equal(resultTitle({ proofId: "p", status: "approved", xpAwarded: 5 }), "Proof sealed");
  assert.equal(resultTitle(rejected), "Not approved");
  assert.equal(resultTitle({ proofId: "p", status: "pending_verification" }), "Pending verification");
});

test("S8 shows an appeal box only once there is an appeal, and an Inbox link only once it is open", () => {
  assert.equal(appealViewOf(null), null);
  assert.equal(appealViewOf(initialAppeal({ proofId: "p1", status: "approved", xpAwarded: 40 })), null);
  const ready = initialAppeal(rejected);
  assert.deepEqual(appealViewOf(ready), appealView(ready));
  assert.equal(opensInbox(null), false);
  assert.equal(opensInbox(ready), false);
  assert.equal(opensInbox({ kind: "sending" }), false);
  assert.equal(opensInbox(afterSend({ ok: false, error: { kind: "offline" } })), false);
  assert.equal(opensInbox(afterSend({ ok: true, value: { appealId: "a1" } })), true);
  assert.equal(opensInbox(initialAppeal({ ...rejected, appealId: "a0" })), true);
});
