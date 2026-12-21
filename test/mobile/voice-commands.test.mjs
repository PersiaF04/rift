import { test } from "node:test";
import assert from "node:assert/strict";

import { route, routes } from "../../apps/mobile/src/navigation/routes.ts";
import { tutorial } from "../../apps/mobile/src/flow/onboardingSteps.ts";
import {
  matchConfirmation,
  matchVoiceCommand,
  normalizeUtterance,
  parseVoiceCommand,
  primaryRoutes,
  triggersFor,
  voicePhrasesFor,
} from "../../apps/mobile/src/voice/commands.ts";
import {
  createCaptionedSpeechOut,
  createReplayVoice,
  createScriptedSpeechIn,
} from "../../apps/mobile/src/voice/ports.ts";

test("every screen's primary action is reachable by its spoken label, aliases, and generic cues", () => {
  for (const r of routes) {
    const phrases = voicePhrasesFor(r.name);
    assert.ok(phrases.length >= 2, `${r.name} needs a label and at least one alias`);
    for (const phrase of [...phrases, "next", "go"]) {
      const cmd = parseVoiceCommand(phrase, r.name);
      assert.equal(cmd.kind, "primary", `${r.name}: "${phrase}"`);
      assert.equal(cmd.label, r.primary.label);
    }
  }
});

test("onboarding pages and tutorial steps resolve their step-specific action and target", () => {
  assert.deepEqual(parseVoiceCommand("start", "Welcome", { page: 1 }),
    { kind: "primary", route: "Welcome", label: "Start", next: "Welcome", nextParams: { page: 2 }, nextTutorialStep: undefined });
  assert.deepEqual(parseVoiceCommand("allow camera", "CameraPriming"),
    { kind: "primary", route: "CameraPriming", label: "Allow camera", next: "Tutorial", nextParams: undefined, nextTutorialStep: undefined });
  tutorial.forEach((step, i) => {
    const cmd = parseVoiceCommand(step.action, "Tutorial", { tutorialStep: i });
    assert.equal(cmd.kind, "primary");
    assert.equal(cmd.label, step.action);
    assert.equal(cmd.nextTutorialStep, i + 1 < tutorial.length ? i + 1 : undefined);
    assert.equal(cmd.next, i + 1 < tutorial.length ? undefined : "Home");
  });
  assert.equal(parseVoiceCommand("open board", "Tutorial", { tutorialStep: 2 }).kind, "unknown");
});

test("utterance normalization ignores casing, punctuation and extra spaces", () => {
  assert.equal(normalizeUtterance("  Open the top Rift! "), "open the top rift");
  const cmd = parseVoiceCommand("  Accept! ", "RiftWindow");
  assert.equal(cmd.kind, "primary");
  assert.equal(cmd.next, "ActiveRift");
});

test("global Keeper commands work from any screen", () => {
  assert.deepEqual(parseVoiceCommand("Hands busy on", "Home"), { kind: "hands_busy", on: true });
  assert.deepEqual(parseVoiceCommand("hands busy off", "ActiveRift"), { kind: "hands_busy", on: false });
  assert.deepEqual(parseVoiceCommand("prove by recall", "ActiveRift"), { kind: "recall" });
  assert.deepEqual(parseVoiceCommand("appeal", "Result"), { kind: "appeal" });
  assert.deepEqual(parseVoiceCommand("repeat", "Judging"), { kind: "repeat" });
  assert.deepEqual(parseVoiceCommand("stop", "Home"), { kind: "stop" });
  assert.deepEqual(parseVoiceCommand("what can I say?", "Lens"), { kind: "help" });
  assert.deepEqual(parseVoiceCommand("my rank", "Home"), { kind: "navigate", target: "Status" });
});

test("unknown utterances return a blunt Keeper hint naming the primary action", () => {
  const cmd = parseVoiceCommand("tell me a joke", "RiftWindow");
  assert.equal(cmd.kind, "unknown");
  assert.match(cmd.hint, /Accept/);
});

test("scripted speech-in replays turns, times out when exhausted, and stops early", async () => {
  const mic = createScriptedSpeechIn(["accept", { ok: false, error: "denied" }]);
  assert.deepEqual(await mic.listen(), { ok: true, transcript: "accept" });
  assert.deepEqual(await mic.listen(), { ok: false, error: "denied" });
  assert.deepEqual(await mic.listen(), { ok: false, error: "timeout" });
  const s = createScriptedSpeechIn(["accept"]); s.stop();
  assert.deepEqual(await s.listen(), { ok: false, error: "timeout" });
});

test("captioned speech-out always emits captions even when muted", async () => {
  const spoken = [], captions = [];
  const muted = createCaptionedSpeechOut({ async speak(t) { spoken.push(t); }, stop() {} }, { muted: true, onCaption: (c) => captions.push(c) });
  await muted.speak("Rift open.");
  assert.deepEqual(captions, ["Rift open."]);
  assert.deepEqual(spoken, []);
});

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
