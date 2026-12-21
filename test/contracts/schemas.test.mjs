import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../../packages/contracts/src/index.ts";

const ok = (s, v) => assert.ok(s.safeParse(v).success, JSON.stringify(s.safeParse(v).error?.issues));
const bad = (s, v) => assert.equal(s.safeParse(v).success, false);
const uuid = (n) => `00000000-0000-4000-8000-00000000000${n}`;

test("ids and errors validate constraints", () => {
  ok(c.PlayerIdSchema, uuid(1));
  bad(c.PlayerIdSchema, "not-a-uuid");
  ok(c.IdempotencyKeySchema, uuid(2));
  ok(c.ServerNonceSchema, "nonce_1234567890abcd");
  bad(c.ServerNonceSchema, "short");
  ok(c.ApiErrorSchema, { code: "rate_limited", message: "slow down", retryAfterSeconds: 30 });
  bad(c.ApiErrorSchema, { code: "rate_limited", message: "slow down" });
  ok(c.ApiErrorSchema, { code: "nonce_expired", message: "expired" });
  bad(c.ApiErrorSchema, { code: "boom", message: "x" });
  bad(c.ApiErrorSchema, { code: "not_found", message: "missing", extra: 1 });
});

test("player and household enforce rank, xp, member bounds and strict keys", () => {
  const player = { id: uuid(1), displayName: "Aria", rank: "D", xp: 120, createdAt: "2026-12-01T10:00:00Z" };
  ok(c.PlayerSchema, player);
  bad(c.PlayerSchema, { ...player, rank: "Z" });
  bad(c.PlayerSchema, { ...player, xp: -1 });
  bad(c.PlayerSchema, { ...player, extra: true });
  const m = { playerId: uuid(1), role: "owner" };
  ok(c.HouseholdSchema, { id: uuid(2), name: "Flat 4B", members: [m] });
  bad(c.HouseholdSchema, { id: uuid(2), name: "Flat 4B", members: [] });
  bad(c.HouseholdSchema, { id: uuid(2), name: "Flat 4B", members: Array.from({ length: 9 }, () => m) });
  bad(c.HouseholdSchema, { id: uuid(2), name: "Flat 4B", members: [m], extra: 1 });
});

test("quest and rota validate verification, slot states and actions", () => {
  const quest = { id: uuid(3), title: "Clear desk", taskType: "tidy", room: "study", effort: 3, verification: "camera" };
  ok(c.QuestSchema, quest);
  bad(c.QuestSchema, { ...quest, verification: "honor" });
  bad(c.QuestSchema, { ...quest, effort: 11 });
  const open = { status: "open", questId: uuid(3), day: "2026-12-07", effort: 3, spotCheck: false };
  const claimed = { ...open, status: "claimed", day: "2026-12-08", assigneeId: uuid(1) };
  const done = { ...claimed, status: "done", day: "2026-12-09", completedAt: "2026-12-09T18:00:00Z" };
  ok(c.RotaWeekSchema, { id: uuid(4), householdId: uuid(2), weekStart: "2026-12-07", slots: [open, claimed, done] });
  bad(c.RotaSlotSchema, { ...open, status: "claimed" });
  bad(c.RotaSlotSchema, { ...claimed, status: "done" });
  ok(c.RotaActionSchema, { type: "claim", rotaId: uuid(4), questId: uuid(3), day: "2026-12-07" });
  bad(c.RotaActionSchema, { type: "teleport", rotaId: uuid(4), questId: uuid(3), day: "2026-12-07" });
});
