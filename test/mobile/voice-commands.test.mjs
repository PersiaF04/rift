import { test } from "node:test";
import assert from "node:assert/strict";

import { routes } from "../../apps/mobile/src/navigation/routes.ts";
import { normalizeUtterance, parseVoiceCommand, voicePhrasesFor } from "../../apps/mobile/src/voice/commands.ts";
import { createCaptionedSpeechOut, createScriptedSpeechIn } from "../../apps/mobile/src/voice/ports.ts";

test("every screen's primary action is reachable by its spoken label, aliases, and generic cues", () => {
  for (const r of routes) {
    const phrases = voicePhrasesFor(r.name);
    assert.ok(phrases.length >= 2, `${r.name} needs a label and at least one alias`);
    for (const phrase of [...phrases, "next", "go"]) {
      const cmd = parseVoiceCommand(phrase, r.name);
      assert.deepEqual(cmd, { kind: "primary", route: r.name, label: r.primary.label, next: r.primary.next }, `${r.name}: "${phrase}"`);
    }
  }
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
  const stoppable = createScriptedSpeechIn(["accept", "seal"]);
  stoppable.stop();
  assert.deepEqual(await stoppable.listen(), { ok: false, error: "timeout" });
});

test("captioned speech-out always emits captions even when muted", async () => {
  const spoken = [];
  const captions = [];
  const raw = { async speak(t) { spoken.push(t); }, stop() {} };
  const muted = createCaptionedSpeechOut(raw, { muted: true, onCaption: (c) => captions.push(c) });
  await muted.speak("Rift open.");
  assert.deepEqual(captions, ["Rift open."]);
  assert.deepEqual(spoken, []);
});
