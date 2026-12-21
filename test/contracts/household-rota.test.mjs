import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../../packages/contracts/src/index.ts";

const ok = (schema, v) => assert.ok(schema.safeParse(v).success, JSON.stringify(schema.safeParse(v).error?.issues));
const bad = (schema, v) => assert.equal(schema.safeParse(v).success, false);
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("PlayerSchema validates ranks, xp and strict keys", () => {
  const player = { id: uuid(1), displayName: "Ava", rank: "E", xp: 0, createdAt: "2026-12-01T09:00:00Z" };
  ok(c.PlayerSchema, player);
  bad(c.PlayerSchema, { ...player, id: "nope" });
  bad(c.PlayerSchema, { ...player, rank: "Z" });
  bad(c.PlayerSchema, { ...player, xp: -1 });
  bad(c.PlayerSchema, { ...player, extra: 1 });
});

test("HouseholdSchema enforces 1 to 8 members and valid roles", () => {
  const member = { playerId: uuid(1), role: "owner" };
  ok(c.HouseholdSchema, { id: uuid(10), name: "Flat 4", members: [member] });
  bad(c.HouseholdSchema, { id: uuid(10), name: "Flat 4", members: [] });
  bad(c.HouseholdSchema, { id: uuid(10), name: "Flat 4", members: Array.from({ length: 9 }, () => member) });
  bad(c.HouseholdSchema, { id: uuid(10), name: "Flat 4", members: [{ playerId: uuid(1), role: "admin" }] });
});

test("QuestSchema validates effort bounds and verification mode", () => {
  const quest = { id: uuid(20), title: "Clear the desk", taskType: "tidy-surface", room: "study", effort: 2, verification: "camera" };
  ok(c.QuestSchema, quest);
  ok(c.QuestSchema, { ...quest, verification: "housemate" });
  bad(c.QuestSchema, { ...quest, effort: 0 });
  bad(c.QuestSchema, { ...quest, effort: 11 });
  bad(c.QuestSchema, { ...quest, verification: "honor" });
});

test("RotaSlotSchema, RotaWeekSchema and RotaActionSchema validate status and actions", () => {
  const base = { questId: uuid(20), day: "2026-12-07", effort: 2, spotCheck: false };
  const open = { status: "open", ...base, day: "2026-12-07" };
  const claimed = { status: "claimed", assigneeId: uuid(1), ...base, day: "2026-12-08" };
  const done = { status: "done", assigneeId: uuid(1), completedAt: "2026-12-09T18:00:00Z", ...base, day: "2026-12-09" };
  ok(c.RotaWeekSchema, { id: uuid(30), householdId: uuid(10), weekStart: "2026-12-07", slots: [open, claimed, done] });
  bad(c.RotaWeekSchema, { id: uuid(30), householdId: uuid(10), weekStart: "2026-12-07", slots: [open, { ...claimed, day: "2026-12-07" }] });
  bad(c.RotaSlotSchema, { status: "claimed", ...base });
  bad(c.RotaSlotSchema, { status: "done", assigneeId: uuid(1), ...base });
  ok(c.RotaActionSchema, { type: "claim", rotaId: uuid(30), questId: uuid(20), day: "2026-12-10" });
  ok(c.RotaActionSchema, { type: "swap", rotaId: uuid(30), questId: uuid(20), day: "2026-12-10", withPlayerId: uuid(2) });
  ok(c.RotaActionSchema, { type: "spot-check", rotaId: uuid(30), questId: uuid(20), day: "2026-12-10", confirmed: true });
  bad(c.RotaActionSchema, { type: "teleport" });
});
