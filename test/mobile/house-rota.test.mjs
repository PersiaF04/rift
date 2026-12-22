import { test } from "node:test";
import assert from "node:assert/strict";

import { claimConflict, claimFeedback, openOffers, rotaWeek, slotActions, slotOwner, swapPeers, swapRequestFeedback, swapResponseFeedback } from "../../apps/mobile/src/house/rota.ts";

const members = ["Persia", "Sam", "Ali", "Jo"].map((name) => ({ id: name.toLowerCase(), name }));
const claim = (day, name, at) => ({ day, memberId: name.toLowerCase(), name, at });

test("a 4-person rota fills all 7 days, turning through members and chores", () => {
  const week = rotaWeek(members, ["Bins", "Dishes", "Floors"]);
  assert.equal(week.length, 7);
  assert.deepEqual(week.map((s) => s.member.name), ["Persia", "Sam", "Ali", "Jo", "Persia", "Sam", "Ali"]);
  assert.deepEqual(week.map((s) => s.chore), ["Bins", "Dishes", "Floors", "Bins", "Dishes", "Floors", "Bins"]);
  assert.deepEqual([rotaWeek([], ["Bins"]), rotaWeek(members, [])], [[], []]);
});

test("Sam claimed it first: the later claim gets the conflict, the earlier one doesn't", () => {
  const week = rotaWeek(members, ["Bins"], [claim(2, "Persia", "08:05"), claim(2, "Sam", "08:00"), claim(5, "Jo", "09:00")]);
  assert.deepEqual(week.map((s) => s.claims.length), [0, 0, 2, 0, 0, 1, 0]);
  const conflict = claimConflict(week, "persia");
  assert.equal(conflict.day, 2);
  assert.equal(conflict.first.name, "Sam");
  assert.equal(claimConflict(week, "sam") ?? claimConflict(week, "jo") ?? claimConflict(week, "ali"), undefined);
});

test("a same-instant tie resolves the same way on every phone", () => {
  const week = rotaWeek(members, ["Bins"], [claim(1, "Sam", "08:00"), claim(1, "Ali", "08:00")]);
  assert.equal(claimConflict(week, "sam").first.name, "Ali");
  assert.equal(claimConflict(week, "ali"), undefined);
});

test("claim and swap feedback spell out success, Sam's conflict, pending swaps and errors", () => {
  assert.equal(claimFeedback({ ok: true, value: { status: "claimed" } }, 0, "Bins"), "Claimed Mon: Bins.");
  assert.equal(claimFeedback({ ok: true, value: { status: "conflict", first: claim(2, "Sam", "08:00") } }, 2, "Floors"), "Sam claimed it first: Wed, Floors. Pick another day.");
  assert.equal(claimFeedback({ ok: false, error: { kind: "offline" } }, 0, "Bins"), "That didn't save. Try again.");
  assert.equal(swapRequestFeedback({ ok: true, value: {} }, 0, "Bins", "Ali"), "Swap requested for Mon (Bins) with Ali. Waiting for acceptance.");
  assert.equal(swapRequestFeedback({ ok: false, error: { kind: "unavailable" } }, 0, "Bins", "Ali"), "That didn't save. Try again.");
  assert.deepEqual([true, false].map((a) => swapResponseFeedback({ ok: true, value: {} }, 1, "Dishes", "Sam", a)),
    ["Accepted Sam's swap for Tue (Dishes).", "Declined Sam's swap for Tue (Dishes)."]);
  assert.deepEqual(swapPeers(members, "persia").map((m) => m.name), ["Sam", "Ali", "Jo"]);
  assert.equal(slotOwner(rotaWeek(members, ["Bins"], [claim(0, "Jo", "08:00")])[0]), "jo");
});

test("an assigned but unclaimed turn offers Claim and Swap; a recorded claim leaves only Swap", () => {
  const week = rotaWeek(members, ["Bins"], [claim(4, "Persia", "08:00"), claim(1, "Sam", "08:00")]);
  assert.deepEqual(slotActions(week[0], "persia", true), ["claim", "swap"]);
  assert.deepEqual(slotActions(week[0], "persia", false), ["claim"]);
  assert.deepEqual(slotActions(week[4], "persia", true), ["swap"]);
  assert.deepEqual(slotActions(week[1], "persia", true), ["claim"]);
});

test("an offer whose sender lost the slot to a claim is no longer offered for acceptance", () => {
  const offer = { id: "swap-1", day: 1, fromMemberId: "sam", toMemberId: "persia", status: "pending" };
  assert.deepEqual(openOffers([offer], rotaWeek(members, ["Bins"]), "persia"), [offer]);
  assert.deepEqual(openOffers([offer], rotaWeek(members, ["Bins"], [claim(1, "Persia", "08:00")]), "persia"), []);
  assert.deepEqual(openOffers([{ ...offer, status: "declined" }], rotaWeek(members, ["Bins"]), "persia"), []);
});
