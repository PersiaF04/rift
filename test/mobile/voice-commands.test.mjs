import { test } from "node:test";
import assert from "node:assert/strict";

import { routes } from "../../apps/mobile/src/navigation/routes.ts";
import { tutorial } from "../../apps/mobile/src/flow/onboardingSteps.ts";
import { normalizeUtterance, parseVoiceCommand, voicePhrasesFor } from "../../apps/mobile/src/voice/commands.ts";
import { createCaptionedSpeechOut, createScriptedSpeechIn } from "../../apps/mobile/src/voice/ports.ts";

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
