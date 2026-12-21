import { test } from "node:test";
import assert from "node:assert/strict";

import { planWeek } from "../../packages/rules/src/rota.ts";
import { DEFAULT_CHORES, fairAssignments, MAX_SETUP_MS, parseMembers } from "../../apps/mobile/src/house/setup.ts";
import { rotaWeek } from "../../apps/mobile/src/house/rota.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const fast = () => Promise.resolve();

test("fairAssignments matches @rift/rules planWeek for a 4-person effort-weighted rota", () => {
  const members = parseMembers("Sam, Ali, Jo", "Persia");
  assert.deepEqual(members.map((m) => m.name), ["Persia", "Sam", "Ali", "Jo"]);
  const ui = fairAssignments(members, DEFAULT_CHORES);
  const rules = planWeek({ members: members.map((m) => m.id), chores: DEFAULT_CHORES.map((c) => ({ id: c.name, effort: c.effort })), loads: {}, weekIndex: 0 });
  for (const a of ui) assert.equal(a.member.id, rules[a.chore]);
  assert.equal(new Set(ui.map((a) => a.member.id)).size, 4);
});

test("usability (#52): house lead sets up a 4-person rota in under 3 minutes", async () => {
  const started = Date.now();
  const p = createReplayProvider({ sleep: fast });
  const members = parseMembers("Sam, Ali, Jo", "Persia");
  const chores = DEFAULT_CHORES.map((c) => c.name);
  const saved = await p.saveHouseholdRota("Flat 3", members, chores, "k-setup-1");
  assert.equal(saved.ok, true);
  assert.deepEqual(saved, await p.saveHouseholdRota("Ignored", members, chores, "k-setup-1"));
  const loaded = await p.getHousehold();
  assert.equal(loaded.ok && loaded.value.members.length, 4);
  assert.equal(rotaWeek(loaded.value.members, loaded.value.chores).length, 7);
  assert.ok(Date.now() - started < MAX_SETUP_MS);
  assert.equal((await p.saveHouseholdRota("Flat 3", [members[0]], chores, "k-bad")).ok, false);
});
