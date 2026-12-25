import { test } from "node:test";
import assert from "node:assert/strict";
import { fairShare, planWeek } from "@rift/rules";

import { emptyDraft, fairAssignments, previewRota, toCreateInput, validateDraft } from "../../apps/mobile/src/house/setup.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const valid = () => ({
  houseName: " Flat 4 ", members: ["Persia", "Sam", "Ali", "Jo"],
  chores: [["Bins", 1], ["Dishes", 2], ["Floors", 3], ["Bathroom", 3], ["Laundry", 2], ["Plants", 1]].map(([name, effort]) => ({ name, effort })),
});

test("a fresh draft has 4 blank members and is not yet valid", () => {
  const d = emptyDraft();
  assert.equal(d.members.length, 4);
  assert.deepEqual(validateDraft(d), ["house_name", "member_name", "no_chores"]);
  assert.equal(emptyDraft(1).members.length, 2);
  assert.equal(emptyDraft(9).members.length, 6);
});

test("a 4-member, 6-chore draft is valid; each bad shape is rejected", () => {
  assert.deepEqual(validateDraft(valid()), []);
  assert.ok(validateDraft({ ...valid(), members: ["Persia"] }).includes("member_count"));
  assert.ok(validateDraft({ ...valid(), members: Array(7).fill("x").map((x, i) => x + i) }).includes("member_count"));
  assert.ok(validateDraft({ ...valid(), members: ["Persia", " persia ", "Ali", "Jo"] }).includes("member_duplicate"));
  assert.ok(validateDraft({ ...valid(), members: ["Persia", "  ", "Ali", "Jo"] }).includes("member_name"));
  assert.ok(validateDraft({ ...valid(), chores: [] }).includes("no_chores"));
  assert.ok(validateDraft({ ...valid(), chores: [{ name: "Bins", effort: 1 }, { name: "bins", effort: 2 }] }).includes("chore_duplicate"));
});

test("the preview equals planWeek and stays within the heaviest chore of fair", () => {
  const d = valid();
  const p = previewRota(d);
  const chores = d.chores.map((c, i) => ({ id: `c${i}`, effort: c.effort }));
  const plan = planWeek({ members: ["m0", "m1", "m2", "m3"], chores, loads: {}, weekIndex: 0 });
  assert.deepEqual(p.assignments.map((a) => a.member), chores.map((c) => d.members[Number(plan[c.id].slice(1))]));
  assert.equal(p.fairShare, fairShare(4, chores));
  const efforts = p.loads.map((l) => l.effort);
  assert.equal(efforts.reduce((a, b) => a + b, 0), 12);
  assert.ok(Math.max(...efforts) - Math.min(...efforts) <= 3);
});

test("toCreateInput sends only cleaned names and chores", () => {
  assert.deepEqual(toCreateInput(valid()).name, "Flat 4");
  assert.deepEqual(Object.keys(toCreateInput(valid())).sort(), ["chores", "members", "name"]);
});

test("replay createHousehold: empty scenario starts with no house, is idempotent on the key", async () => {
  const p = createReplayProvider({ scenario: "empty" });
  assert.deepEqual(await p.getHousehold(), { ok: true, value: null });
  const input = toCreateInput(valid());
  const a = await p.createHousehold(input, "k1");
  const b = await p.createHousehold({ ...input, name: "Other" }, "k1");
  assert.equal(a.ok && b.ok && b.value.name, "Flat 4");
  const h = (await p.getHousehold()).value;
  assert.equal(h.members.length, 4);
  assert.equal(h.chores.length, 6);
});

test("fairAssignments gives the heaviest chore first to the least-loaded member and is empty without members", () => {
  const sam = { id: "m-a", name: "Sam" }, ali = { id: "m-b", name: "Ali" };
  const chores = [{ name: "Bins", effort: 1 }, { name: "Bathroom", effort: 3 }, { name: "Dishes", effort: 2 }];
  assert.deepEqual(fairAssignments([ali, sam], chores).map((a) => `${a.chore}:${a.member.name}`), ["Bathroom:Sam", "Dishes:Ali", "Bins:Ali"]);
  assert.deepEqual(fairAssignments([], chores), []);
  assert.deepEqual(fairAssignments([sam], []), []);
});
