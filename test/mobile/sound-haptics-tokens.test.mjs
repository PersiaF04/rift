import { test } from "node:test";
import assert from "node:assert/strict";

import { haptics, sound } from "../../apps/mobile/src/theme/tokens.ts";
import { soundCatalog } from "../../apps/mobile/src/sound/catalog.ts";
import { defaultMixLevels } from "../../apps/mobile/src/sound/mixer.ts";
import { proofSealSpec, rankUpSpec, riftOpeningSpec } from "../../apps/mobile/src/moments/specs.ts";

const moments = (reduced) => [riftOpeningSpec("desk", reduced), proofSealSpec(40, reduced), rankUpSpec("E", "D", reduced)];

test("sound mix tokens keep UI cues below signature moments and drive the mixer defaults", () => {
  assert.ok(sound.mix.ui < sound.mix.signature);
  assert.ok(sound.maxCueMs.ui < sound.maxCueMs.signature);
  assert.deepEqual(defaultMixLevels, { master: 1, signature: 1, ui: 0.6 });
  assert.deepEqual(defaultMixLevels, { ...sound.mix });
});

test("every catalogued cue stays within its bus length and gain tokens", () => {
  for (const spec of Object.values(soundCatalog)) {
    const ms = spec.tones.reduce((sum, tone) => sum + tone.ms, 0);
    assert.ok(ms <= sound.maxCueMs[spec.bus], `${spec.cue} is ${ms}ms on ${spec.bus}`);
    assert.ok(spec.gain > 0 && spec.gain <= 1, `${spec.cue} gain ${spec.gain}`);
    for (const tone of spec.tones) assert.ok(tone.gain <= sound.maxToneGain, `${spec.cue} tone gain ${tone.gain}`);
    if (spec.meaningful) assert.ok(spec.caption.length > 0, `${spec.cue} needs on-screen text`);
  }
});

test("haptic tokens are four patterns and every role maps to one of them", () => {
  assert.deepEqual([...haptics.patterns], ["light", "medium", "heavy", "success"]);
  for (const [role, pattern] of Object.entries(haptics.role)) assert.ok(haptics.patterns.includes(pattern), role);
  assert.equal(new Set(Object.values(haptics.role)).size, haptics.patterns.length);
});

test("signature moments only use token haptics, and reduced motion keeps exactly one", () => {
  for (const spec of moments(false)) {
    for (const frame of spec.frames) if (frame.haptic) assert.ok(haptics.patterns.includes(frame.haptic), `${spec.kind}:${frame.id}`);
  }
  for (const spec of moments(true)) {
    assert.equal(spec.frames.filter((f) => f.haptic).length, 1, spec.kind);
  }
});
