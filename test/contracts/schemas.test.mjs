import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../../packages/contracts/src/index.ts";
import * as f from "../../packages/contracts/fixtures/index.ts";

const ok = (schema, v) => assert.ok(schema.safeParse(v).success, JSON.stringify(schema.safeParse(v).error?.issues));
const bad = (schema, v) => assert.equal(schema.safeParse(v).success, false);

test("fixtures parse with their own schemas", () => {
  assert.equal(f.players.length, 5);
  assert.equal(f.household.members.length, 5);
  f.players.forEach((p) => ok(c.PlayerSchema, p));
  ok(c.HouseholdSchema, f.household);
  ok(c.RotaWeekSchema, f.rotaWeek);
  assert.equal(f.rotaWeek.slots.length, 7);
  f.quests.forEach((q) => ok(c.QuestSchema, q));
  for (const [state, p] of [["pending", f.pendingProof], ["approved", f.approvedProof], ["rejected", f.rejectedProof], ["appealed", f.appealedProof]]) {
    assert.equal(p.state, state);
    ok(c.ProofSchema, p);
  }
  ok(c.ProofSubmissionSchema, f.cameraSubmission);
  ok(c.ProofSubmissionSchema, f.housemateSubmission);
});

test("player: bad uuid, unknown rank, extra keys", () => {
  const p = f.players[0];
  bad(c.PlayerSchema, { ...p, id: "nope" });
  bad(c.PlayerSchema, { ...p, rank: "Z" });
  bad(c.PlayerSchema, { ...p, extra: 1 });
  bad(c.PlayerSchema, { ...p, xp: -1 });
});

test("household: 0 and 9 members rejected", () => {
  bad(c.HouseholdSchema, { ...f.household, members: [] });
  const nine = Array.from({ length: 9 }, () => f.household.members[0]);
  bad(c.HouseholdSchema, { ...f.household, members: nine });
});

test("rota: claimed slot needs an assignee; actions are validated", () => {
  const { assigneeId, ...noAssignee } = f.rotaWeek.slots[1];
  bad(c.RotaSlotSchema, noAssignee);
  bad(c.RotaActionSchema, { type: "teleport" });
  ok(c.RotaActionSchema, { type: "claim", rotaId: f.rotaWeek.id, questId: f.quests[0].id, day: "2026-12-10" });
});

test("xp award: integer, non-negative amount", () => {
  const a = f.approvedProof.award;
  ok(c.XpAwardSchema, a);
  bad(c.XpAwardSchema, { ...a, amount: -5 });
  bad(c.XpAwardSchema, { ...a, amount: 1.5 });
});

test("errors: rate_limited requires retryAfterSeconds", () => {
  bad(c.ApiErrorSchema, { code: "rate_limited", message: "slow down" });
  ok(c.ApiErrorSchema, { code: "rate_limited", message: "slow down", retryAfterSeconds: 30 });
  ok(c.ApiErrorSchema, { code: "nonce_expired", message: "expired" });
  bad(c.ApiErrorSchema, { code: "boom", message: "x" });
});
