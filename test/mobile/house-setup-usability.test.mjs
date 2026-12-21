import { test } from "node:test";
import assert from "node:assert/strict";
import { planWeek } from "../../packages/rules/src/rota.ts";
import { DEFAULT_CHORES, fairAssignments, parseMembers } from "../../apps/mobile/src/house/setup.ts";
import { rotaWeek } from "../../apps/mobile/src/house/rota.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const fast = () => Promise.resolve();
const chores = DEFAULT_CHORES.map((c) => c.name);

test("fairAssignments matches @rift/rules planWeek for a 4-person effort-weighted rota", () => {
  const members = parseMembers("Sam, Ali, Jo", "Persia");
  assert.deepEqual(members.map((m) => m.name), ["Persia", "Sam", "Ali", "Jo"]);
  const ui = fairAssignments(members, DEFAULT_CHORES);
  const rules = planWeek({ members: members.map((m) => m.id), chores: DEFAULT_CHORES.map((c) => ({ id: c.name, effort: c.effort })), loads: {}, weekIndex: 0 });
  for (const a of ui) assert.equal(a.member.id, rules[a.chore]);
  assert.equal(new Set(ui.map((a) => a.member.id)).size, 4);
});

test("saveHouseholdRota creates a 4-person rota from empty and replays idempotently", async () => {
  const p = createReplayProvider({ scenario: "empty", sleep: fast });
  assert.deepEqual(await p.getHousehold(), { ok: true, value: null });
  const members = parseMembers("Sam, Ali, Jo", "Persia");
  const saved = await p.saveHouseholdRota("Flat 3", members, chores, "k-setup-1");
  assert.equal(saved.ok, true);
  assert.deepEqual(saved, await p.saveHouseholdRota("Ignored", members, chores, "k-setup-1"));
  const loaded = await p.getHousehold();
  assert.equal(loaded.ok && loaded.value.members.length, 4);
  assert.equal(rotaWeek(loaded.value.members, loaded.value.chores).length, 7);
});

test("saveHouseholdRota validates input, honours error/offline, and does not cache failures", async () => {
  const members = parseMembers("Sam, Ali, Jo", "Persia");
  const p = createReplayProvider({ sleep: fast });
  assert.equal((await p.saveHouseholdRota("  ", members, chores, "k-retry")).ok, false);
  assert.equal((await p.saveHouseholdRota("Flat 3", [members[0]], chores, "k-bad-m")).ok, false);
  assert.equal((await p.saveHouseholdRota("Flat 3", members, [], "k-bad-c")).ok, false);
  assert.equal((await p.saveHouseholdRota("Flat 3", members, chores, "k-retry")).ok, true);
  assert.deepEqual(await createReplayProvider({ scenario: "error", sleep: fast }).saveHouseholdRota("Flat 3", members, chores, "k-err"), { ok: false, error: { kind: "unavailable" } });
  assert.deepEqual(await createReplayProvider({ scenario: "offline", sleep: fast }).saveHouseholdRota("Flat 3", members, chores, "k-off"), { ok: false, error: { kind: "offline" } });
});
