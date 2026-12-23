import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { trialView } from "../../apps/mobile/src/progression/trial.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const sample = {
  id: "trial-d-1", fromRank: "E", targetRank: "D", status: "eligible",
  tasks: [{ id: "t1", taskType: "chore", effort: 2, status: "approved" }, { id: "t2", taskType: "study", effort: 2, status: "pending" }],
};

test("trialView formats tasks for VoiceOver and handles eligible, open, passed, expired and offline states", () => {
  const elig = trialView(sample);
  assert.equal(elig.action.label, "Begin trial");
  assert.equal(elig.progress, "1 of 2 tasks approved");
  assert.equal(elig.tasks[0].accessibilityLabel, "Chore, effort 2 of 3, Approved");
  assert.equal(trialView({ ...sample, status: "open", expiresAt: "2026-12-12T00:00:00Z" }).action.kind, "home");
  assert.equal(trialView({ ...sample, status: "passed" }).action.kind, "rankUp");
  assert.equal(trialView({ ...sample, status: "expired" }).action.label, "Begin trial");
  assert.match(trialView(sample, "offline").note, /Resume later/);
  assert.equal(trialView(sample, "starting").action.busy, true);
});

test("ReplayProvider starts a Rank Trial idempotently and supports empty/offline scenarios", async () => {
  const p = createReplayProvider({ sleep: async () => {} });
  assert.equal((await p.getStatus()).value.trialEligible, true);
  const key = randomUUID();
  const first = await p.startRankTrial(key);
  assert.ok(first.ok && first.value.status === "open");
  assert.deepEqual(await p.startRankTrial(key), first);
  assert.equal((await p.getStatus()).value.openTrial, true);
  assert.equal((await createReplayProvider({ scenario: "empty", sleep: async () => {} }).getRankTrial()).value, null);
  assert.deepEqual(await createReplayProvider({ scenario: "offline", sleep: async () => {} }).getRankTrial(), { ok: false, error: { kind: "offline" } });
});
