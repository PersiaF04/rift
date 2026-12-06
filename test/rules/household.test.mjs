import { test } from "node:test";
import assert from "node:assert/strict";
import {
  inviteStatus, imbalance, weekIndexOf, spotCheckSelected, pickConfirmer, unitHash, planWeek, loadsAfter,
} from "../../packages/rules/src/index.ts";

const inv = (o = {}) => ({ expiresAt: 1000, revokedAt: null, uses: 0, maxUses: 1, ...o });

test("invite status: ok, expired at the boundary, revoked wins, used up", () => {
  assert.equal(inviteStatus(inv(), 999), "ok");
  assert.equal(inviteStatus(inv(), 1000), "expired");
  assert.equal(inviteStatus(inv({ revokedAt: 5 }), 2000), "revoked");
  assert.equal(inviteStatus(inv({ uses: 1 }), 10), "used_up");
  assert.equal(inviteStatus(inv({ uses: 2, maxUses: 3 }), 10), "ok");
});

test("imbalance is (max-min)/mean and 0 for empty or zero-mean", () => {
  assert.equal(imbalance([]), 0);
  assert.equal(imbalance([0, 0]), 0);
  assert.equal(imbalance([9, 11]), 0.2);
});

test("seeded 5-person house over 4 weeks stays within 10% effort", () => {
  const members = ["a", "b", "c", "d", "e"];
  const chores = [3, 3, 2, 2, 2, 1, 1, 1, 3, 2].map((effort, i) => ({ id: `c${i}`, effort }));
  let loads = Object.fromEntries(members.map((m) => [m, 0]));
  for (let w = 0; w < 4; w++) {
    const a = planWeek({ members, chores, loads, weekIndex: weekIndexOf("2026-01-05") + w });
    loads = loadsAfter(loads, chores, a);
  }
  assert.ok(imbalance(Object.values(loads)) <= 0.1, JSON.stringify(loads));
});

test("weekIndexOf advances by one per 7 days", () => {
  assert.equal(weekIndexOf("2026-01-12") - weekIndexOf("2026-01-05"), 1);
});

test("spot-check sampling is deterministic and tracks the rate", () => {
  assert.equal(spotCheckSelected("p1", "h", 0.2), spotCheckSelected("p1", "h", 0.2));
  assert.equal(spotCheckSelected("p1", "h", 0), false);
  assert.equal(spotCheckSelected("p1", "h", 1), true);
  const n = 5000;
  const hits = Array.from({ length: n }, (_, i) => spotCheckSelected(`proof-${i}`, "salt", 0.2)).filter(Boolean).length;
  assert.ok(Math.abs(hits / n - 0.2) < 0.03, String(hits / n));
  assert.ok(unitHash("x") >= 0 && unitHash("x") < 1);
});

test("pickConfirmer never picks the doer and returns null when alone", () => {
  assert.equal(pickConfirmer(["a"], "a", () => 0), null);
  for (const r of [0, 0.4, 0.99]) assert.notEqual(pickConfirmer(["a", "b", "c"], "b", () => r), "b");
  assert.equal(pickConfirmer(["a", "b", "c"], "b", () => 0.99), "c");
});

test("planConfirmation: ungated always confirms, gated is sampled, doer excluded", async () => {
  const { planConfirmation } = await import("../../packages/rules/src/index.ts");
  const base = { proofId: "p", salt: "s", members: ["a", "b"], doerId: "a", rand: () => 0 };
  assert.deepEqual(planConfirmation({ ...base, gated: false }), { kind: "housemate_confirm", confirmerId: "b" });
  assert.deepEqual(planConfirmation({ ...base, gated: true, rate: 1 }), { kind: "spot_check", confirmerId: "b" });
  assert.equal(planConfirmation({ ...base, gated: true, rate: 0 }), null);
  assert.equal(planConfirmation({ ...base, members: ["a"], gated: false }), null);
});

test("weekIndexOf matches the epoch week count", () => {
  assert.equal(weekIndexOf("1970-01-01"), 0);
  assert.equal(weekIndexOf("2026-01-05"), Math.floor(Date.UTC(2026, 0, 5) / (7 * 864e5)));
  assert.equal(weekIndexOf("2024-02-29"), Math.floor(Date.UTC(2024, 1, 29) / (7 * 864e5)));
});
