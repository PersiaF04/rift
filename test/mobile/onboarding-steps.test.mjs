import { test } from "node:test";
import assert from "node:assert/strict";

import { nextTutorialStep, skipTarget, tutorial, tutorialComplete, welcomeNext } from "../../apps/mobile/src/flow/onboardingSteps.ts";
import { loadScreen, readTutorialRift, toState } from "../../apps/mobile/src/screens/load.ts";
import { onboarding } from "../../apps/mobile/src/navigation/onboarding.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const replay = (scenario, recordings) => createReplayProvider({ scenario, recordings, sleep: async () => {} });

test("the welcome flow walks its steps; finishing or skipping lands in the tutorial Rift", () => {
  assert.deepEqual(welcomeNext("Welcome", 1), { name: "Welcome", params: { page: 2 } });
  assert.deepEqual(welcomeNext("Welcome", undefined), { name: "Welcome", params: { page: 2 } });
  assert.deepEqual(welcomeNext("Welcome", Number.NaN), { name: "Welcome", params: { page: 2 } });
  assert.equal(welcomeNext("Welcome", 99), undefined);
  assert.deepEqual(welcomeNext("Welcome", 2), { name: "CameraPriming", params: undefined });
  assert.deepEqual(welcomeNext("CameraPriming"), skipTarget);
  assert.equal(welcomeNext("Home"), undefined);
  assert.equal(skipTarget.name, "Tutorial");
  assert.ok(!onboarding.some((s) => s.route === skipTarget.name));
});

test("the tutorial walks every Keeper window once, then completes on the quest board", () => {
  const seen = [0];
  for (let i = nextTutorialStep(0); i !== undefined; i = nextTutorialStep(i)) seen.push(i);
  assert.deepEqual(seen, tutorial.map((_, i) => i));
  assert.equal(tutorialComplete.name, "Home");
  for (const s of tutorial) assert.ok(s.kicker && s.title && s.body && s.action, s.title);
});

test("online the tutorial Rift comes from the selected provider; offline it plays from local replay", async () => {
  assert.deepEqual(await loadScreen("Tutorial", replay("normal")), { kind: "ready", data: { lines: ["Clear the desk, about 40 XP"] } });
  const offline = await loadScreen("Tutorial", replay("offline"));
  assert.match(offline.data.lines[1], /runs offline. Nothing is awarded until the server checks a proof/);
});

test("an outage is a retryable error; a missing tutorial Rift is not", async () => {
  assert.deepEqual(await loadScreen("Tutorial", replay("error")), { kind: "error", retryable: true });
  const none = replay("normal", { board: { asOf: "2026-12-05T09:00:00Z", rifts: [] } });
  assert.deepEqual(toState(await readTutorialRift(replay("offline"), none)), { kind: "error", retryable: false });
});
