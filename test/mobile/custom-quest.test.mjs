import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { allowedProofKinds, allowedProofKindsFor, validateCustomQuest } from "../../apps/mobile/src/quests/customQuest.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const base = { title: "Clear the table", kind: "chore", effort: 1, cadence: "daily", proofKind: "housemate" };

test("inline validation catches blank, short and overly long titles", () => {
  assert.match(validateCustomQuest({ ...base, title: "   " }).errors.title, /Enter a quest title/);
  assert.match(validateCustomQuest({ ...base, title: "ab" }).errors.title, /at least 3/);
  assert.match(validateCustomQuest({ ...base, title: "a".repeat(61) }).errors.title, /under 60/);
});

test("inline validation enforces effort, cadence and per-task-type gate-allowed proof kinds", () => {
  const unapproved = validateCustomQuest({ ...base, effort: 4, cadence: "monthly", proofKind: "camera" });
  assert.equal(unapproved.ok, false);
  assert.ok(unapproved.errors.effort && unapproved.errors.cadence);
  assert.match(unapproved.errors.proofKind, /not allowed by the gate/);
  assert.equal(allowedProofKinds.includes("camera"), false);
  assert.equal(allowedProofKindsFor("chore", ["chore"]).includes("camera"), true);
  assert.equal(allowedProofKindsFor("reading", ["chore"]).includes("camera"), false);
});

test("valid custom quest trims the title and saves to the board", async () => {
  const res = validateCustomQuest({ ...base, title: "  Clear the table  " });
  assert.equal(res.ok, true);
  assert.equal(res.value.title, "Clear the table");
  const provider = createReplayProvider({ scenario: "normal", sleep: async () => {} });
  const saved = await provider.addQuest(res.value, randomUUID());
  assert.equal(saved.ok && saved.value.title, "Clear the table");
});
