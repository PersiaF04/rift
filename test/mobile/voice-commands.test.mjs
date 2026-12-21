import { test } from "node:test";
import assert from "node:assert/strict";

import { route, routes } from "../../apps/mobile/src/navigation/routes.ts";
import { matchConfirmation, matchVoiceCommand, primaryRoutes, triggersFor } from "../../apps/mobile/src/voice/commands.ts";
import { createReplayVoice } from "../../apps/mobile/src/voice/ports.ts";

test("every route with a primary action in routes.ts is reachable by voice", () => {
  const withPrimary = routes.filter((r) => r.primary);
  assert.deepEqual(primaryRoutes(), withPrimary.map((r) => r.name));
  for (const r of withPrimary) {
    const triggers = triggersFor(r.name);
    assert.ok(triggers.length >= 1, `${r.name} has no voice triggers`);
    for (const phrase of triggers) {
      const m = matchVoiceCommand(r.name, phrase, 0.95);
      assert.ok(m.kind === "execute" || m.kind === "confirm", `${r.name} phrase "${phrase}" got ${m.kind}`);
      assert.equal(m.action, "primary");
      assert.equal(m.label, route(r.name).primary.label);
    }
  }
});

test("noisy audio never executes; mid-confidence and irreversible actions require confirmation", () => {
  assert.deepEqual(matchVoiceCommand("Home", "start rift", 0.65), { kind: "noisy", confidence: 0.65 });
  assert.equal(matchVoiceCommand("Home", "start rift", 0.78).kind, "confirm");
  assert.equal(matchVoiceCommand("Home", "start rift", 0.92).kind, "execute");
  for (const name of ["ProofCapture", "Household", "RotaWeek", "SpotCheck"]) {
    const phrase = triggersFor(name)[0];
    assert.equal(matchVoiceCommand(name, phrase, 0.99).kind, "confirm", `${name} must confirm`);
  }
  assert.equal(matchVoiceCommand("Result", "appeal this result", 0.99).kind, "confirm");
  assert.deepEqual(matchVoiceCommand("Result", "What's the verdict?", 0.95), { kind: "execute", action: "read_result", label: "Read result" });
});

test("pause works immediately on any route, ambiguous transcripts never auto-run, and confirmation parses yes/no", () => {
  assert.deepEqual(matchVoiceCommand("ProofCapture", "Stop listening", 0.72), { kind: "execute", action: "pause", label: "Stop listening" });
  assert.equal(matchVoiceCommand("Result", "continue and appeal", 0.95).kind, "ambiguous");
  assert.equal(matchVoiceCommand("Home", "make coffee", 0.95).kind, "unmatched");
  assert.equal(matchConfirmation("Yes!"), "yes");
  assert.equal(matchConfirmation("Cancel"), "no");
  assert.equal(matchConfirmation("maybe"), "unknown");
});

test("replay voice port serves recorded outcomes and tracks spoken captions", async () => {
  const spoken = [];
  const port = createReplayVoice({
    permission: "undetermined",
    requestResult: "granted",
    outcomes: [{ kind: "heard", transcript: "Start Rift", confidence: 0.93 }, { kind: "timeout" }],
    spoken,
  });
  assert.equal(await port.permission(), "undetermined");
  assert.equal(await port.requestPermission(), "granted");
  assert.equal(await port.permission(), "granted");
  assert.deepEqual(await port.listen(), { kind: "heard", transcript: "Start Rift", confidence: 0.93 });
  assert.deepEqual(await port.listen(), { kind: "timeout" });
  await port.speak("A Rift has opened.");
  assert.deepEqual(spoken, ["A Rift has opened."]);
});
