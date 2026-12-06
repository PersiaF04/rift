import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ApiErrorSchema,
  HouseholdSchema,
  PlayerSchema,
  RotaSlotSchema,
} from "../../packages/contracts/src/index.ts";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ok = (schema, v) => assert.equal(schema.safeParse(v).success, true);
const bad = (schema, v) => assert.equal(schema.safeParse(v).success, false);

test("ApiError", () => {
  ok(ApiErrorSchema, { code: "not_found", message: "nope" });
  ok(ApiErrorSchema, { code: "rate_limited", message: "slow down", retryAfterSeconds: 30 });
  bad(ApiErrorSchema, { code: "rate_limited", message: "slow down" });
  bad(ApiErrorSchema, { code: "teapot", message: "x" });
  bad(ApiErrorSchema, { code: "not_found", message: "nope", extra: 1 });
});

const member = (n) => ({ playerId: uuid(n), role: "member" });
const household = (members) => ({ id: uuid(100), name: "Flat 4", members });

test("Household has 1 to 8 members", () => {
  ok(HouseholdSchema, household([member(1)]));
  ok(HouseholdSchema, household(Array.from({ length: 8 }, (_, i) => member(i + 1))));
  bad(HouseholdSchema, household([]));
  bad(HouseholdSchema, household(Array.from({ length: 9 }, (_, i) => member(i + 1))));
  bad(HouseholdSchema, { ...household([member(1)]), extra: 1 });
});

const day = "2026-12-07";
const slot = { questId: uuid(2), day, effort: 3, spotCheck: false };

test("RotaSlot union", () => {
  ok(RotaSlotSchema, { status: "open", ...slot });
  ok(RotaSlotSchema, { status: "claimed", assigneeId: uuid(1), ...slot });
  ok(RotaSlotSchema, { status: "done", assigneeId: uuid(1), completedAt: "2026-12-07T10:00:00Z", ...slot });
  bad(RotaSlotSchema, { status: "claimed", ...slot });
  bad(RotaSlotSchema, { status: "done", assigneeId: uuid(1), ...slot });
  bad(RotaSlotSchema, { status: "open", ...slot, extra: 1 });
});

const player = { id: uuid(1), displayName: "Ana", rank: "E", xp: 0, createdAt: "2026-12-01T09:00:00Z" };

test("Player", () => {
  ok(PlayerSchema, player);
  bad(PlayerSchema, { ...player, rank: "Z" });
  bad(PlayerSchema, { ...player, xp: -1 });
  bad(PlayerSchema, { ...player, id: "not-a-uuid" });
  bad(PlayerSchema, { ...player, extra: 1 });
});
