import { test } from "node:test";
import assert from "node:assert/strict";

import { claimConflict, claimFeedback, rotaWeek, swapFeedback, swapTarget } from "../../apps/mobile/src/house/rota.ts";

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

test("claim and swap feedback spell out success, Sam's conflict and errors", () => {
  assert.equal(claimFeedback({ ok: true, value: { status: "claimed" } }, 0, "Bins"), "Claimed Mon: Bins.");
  assert.equal(claimFeedback({ ok: true, value: { status: "conflict", first: claim(2, "Sam", "08:00") } }, 2, "Floors"),
    "Sam claimed it first: Wed, Floors. Pick another day.");
  assert.equal(claimFeedback({ ok: false, error: { kind: "offline" } }, 0, "Bins"), "That didn't save. Try again.");
  assert.equal(swapFeedback({ ok: true, value: {} }, 0, "Bins", "Sam"), "Swapped Mon (Bins) with Sam.");
  assert.equal(swapFeedback({ ok: false, error: { kind: "unavailable" } }, 0, "Bins", "Sam"), "That didn't save. Try again.");
  assert.equal(swapTarget(members, "persia").name, "Sam");
  assert.equal(swapTarget([members[0]], "persia"), undefined);
});
