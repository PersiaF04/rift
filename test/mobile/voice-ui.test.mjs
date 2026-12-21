import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const voiceBar = readFileSync("apps/mobile/src/voice/VoiceBar.tsx", "utf8");
const stubScreen = readFileSync("apps/mobile/src/screens/StubScreen.tsx", "utf8");
const usability = readFileSync("docs/design/usability/voice-hands-busy.md", "utf8");

test("VoiceBar is wired into StubScreen and keeps one primary action per screen", () => {
  assert.match(stubScreen, /<VoiceBar\b/);
  assert.match(stubScreen, /onPrimary=/);
  // Every Button inside VoiceBar must be secondary so the screen keeps a single primary CTA.
  const buttons = [...voiceBar.matchAll(/<Button\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(buttons.length >= 3, "expected toggle, speak and recall/verdict buttons");
  for (const tag of buttons) assert.match(tag, /variant="secondary"/, `non-secondary button in VoiceBar: ${tag}`);
});

test("VoiceBar renders captions, Recall inputs and verdict readout using theme tokens only", () => {
  assert.match(voiceBar, /accessibilityLiveRegion="polite"/);
  assert.match(voiceBar, /Spoken Recall check \(2 questions\)/);
  assert.match(voiceBar, /Speak answer/);
  assert.match(voiceBar, /Hear result/);
  assert.doesNotMatch(voiceBar, /#[0-9a-fA-F]{3,8}\b/, "VoiceBar must not hard-code hex colours");
});

test("hands-busy usability record covers start, Recall, verdict, noisy room and fallbacks", () => {
  for (const term of ["Start a Rift", "Recall", "verdict", "Noisy room", "390px", "360px"]) {
    assert.match(usability, new RegExp(term, "i"), `missing ${term} in usability record`);
  }
});
