import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { nextTutorialStep, skipTarget, tutorial, tutorialComplete } from "../../apps/mobile/src/flow/onboardingSteps.ts";
import { destination, initialParams } from "../../apps/mobile/src/navigation/linking.ts";
import { initialRoute } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { afterSend, appealView, initialAppeal } from "../../apps/mobile/src/result/verdict.ts";
import { firstScreen } from "../../apps/mobile/src/screens/content.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const replay = (scenario = "normal") => createReplayProvider({ scenario, sleep: async () => {} });
const lens = () => createReplayLens();

// Walks primary taps from a starting route until `stopAt` (after at least one tap) or a dead end.
function walkPrimary(start, params, stopAt, maxTaps = 20) {
  let at = { name: start, params };
  const visited = [start];
  let taps = 0;
  while (taps < maxTaps) {
    const next = destination(at.name, at.params);
    if (!next) break;
    taps++;
    at = next;
    visited.push(at.name);
    if (at.name === stopAt) break;
  }
  return { visited, taps };
}

test("grinder persona: 14 taps from Welcome through tutorial and one full Rift loop back to Home", async () => {
  const onboard = walkPrimary(initialRoute, initialParams, "Tutorial");
  assert.deepEqual(onboard.visited, ["Welcome", "Welcome", "CameraPriming", "Tutorial"]);
  let tutTaps = 0;
  for (let i = 0; i !== undefined; i = nextTutorialStep(i)) tutTaps++;
  assert.equal(tutTaps, tutorial.length);
  const loop = walkPrimary(tutorialComplete.name, undefined, "Home");
  assert.deepEqual(loop.visited, ["Home", "RiftWindow", "ActiveRift", "ProofCapture", "Judging", "Result", "RankUp", "Home"]);
  assert.equal(onboard.taps + tutTaps + loop.taps, 14);
  for (const name of ["Home", "RiftWindow", "Result"]) assert.equal((await loadScreen(name, replay(), lens())).kind, "ready", name);
});

test("house lead persona: opt-in toggle plus 3 taps around Household -> RotaWeek -> SpotCheck -> Household", async () => {
  const p = replay();
  const toggled = await p.setChatOptIn(true, "11111111-1111-4111-8111-111111111111");
  assert.equal(toggled.ok && toggled.value.chatOptIn, true);
  const walk = walkPrimary("Household", undefined, "Household");
  assert.deepEqual(walk.visited, ["Household", "RotaWeek", "SpotCheck", "Household"]);
  assert.equal(walk.taps + 1, 4);
});

test("housemate persona: 2 taps from Invite to RotaWeek and sees the claim conflict", async () => {
  const walk = walkPrimary("Invite", undefined, "RotaWeek");
  assert.deepEqual(walk.visited, ["Invite", "Household", "RotaWeek"]);
  assert.equal(walk.taps, 2);
  const rota = await loadScreen("RotaWeek", replay(), lens());
  assert.equal(rota.kind, "ready");
  assert.match(rota.data.lines.at(-1), /Sam claimed it first/);
});

test("returning player persona: 5 taps offline via tutorial Rift to Home, plus one-tap appeal on rejection", async () => {
  assert.equal(skipTarget.name, "Tutorial");
  assert.equal((await loadScreen("Tutorial", replay("offline"), lens())).kind, "ready");
  assert.equal(1 + tutorial.length, 5);
  const p = replay("rejected");
  const verdict = await p.getVerdict("proof-replay");
  assert.equal(verdict.ok && verdict.value.status, "rejected");
  assert.equal(appealView(initialAppeal(verdict.value)).action, "Appeal");
  const sent = afterSend(await p.appeal("proof-replay", "22222222-2222-4222-8222-222222222222"));
  assert.equal(appealView(sent).title, "Appeal sent");
});

test("recorded P0/P1 findings match current shell (open dead ends; #2 copy half resolved by #308)", () => {
  const reachable = new Set([
    ...walkPrimary(initialRoute, initialParams, "Tutorial").visited,
    ...walkPrimary("Home", undefined, "Home").visited,
  ]);
  for (const isolated of ["Lens", "Status", "Household", "RotaWeek", "Invite", "SpotCheck"]) {
    assert.equal(reachable.has(isolated), false, `${isolated} became reachable — update docs/design/usability/m1.md`);
  }
  assert.equal(destination("Status", undefined), undefined);
  // Finding #2 copy half RESOLVED by #308 ("game" surfaced on step 1); E-to-S stays on step 2.
  const firstCopy = `${firstScreen().title} ${firstScreen().body}`;
  assert.match(firstCopy, /\bgame\b/i, "finding #2 copy half regressed: S1 step 1 lost game framing resolved by #308");
  assert.doesNotMatch(firstCopy, /\bE to S\b/i, "E to S moved to S1 step 1 — update docs/design/usability/m1.md");
});

test("M1 usability report exists with 10-second test, all four personas and ranked findings", () => {
  const md = readFileSync("docs/design/usability/m1.md", "utf8");
  assert.match(md, /10-second test/i);
  assert.match(md, /RESOLVED by #308/i);
  for (const p of ["Grinder", "House lead", "Housemate", "Returning player"]) assert.match(md, new RegExp(`\\b${p}\\b`));
  for (const sev of ["P0", "P1", "P2"]) assert.match(md, new RegExp(`\\*\\*${sev}\\*\\*`));
});
