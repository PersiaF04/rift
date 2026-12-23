import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { scanDesk } from "../../apps/mobile/src/flow/tutorial.ts";
import {
  DEFAULT_TUTORIAL_XP,
  glyphSurfaceTag,
  parseTutorialReward,
  proofMethodKey,
  RIFT_GLYPH_HEIGHT,
  riftGlyphMotion,
} from "../../apps/mobile/src/flow/tutorialCard.ts";
import { t } from "../../apps/mobile/src/i18n/index.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";

test("parseTutorialReward extracts XP preview and falls back cleanly", () => {
  assert.equal(parseTutorialReward("Clear the desk, about 40 XP"), 40);
  assert.equal(parseTutorialReward("Empty the sink, about 60 XP"), 60);
  assert.equal(parseTutorialReward(undefined), DEFAULT_TUTORIAL_XP);
  assert.equal(parseTutorialReward("No reward listed"), DEFAULT_TUTORIAL_XP);
});

test("proofMethodKey maps scan mode to a plain-English sentence without debug text", () => {
  for (const mode of ["ar", "fallback", null]) {
    const key = proofMethodKey(mode ? { mode } : null);
    const sentence = t(key);
    assert.ok(sentence.length > 20, `expected plain sentence for ${mode}`);
    assert.doesNotMatch(sentence, /Hidden on this phone|Lens view|Flat view/i);
  }
  assert.equal(proofMethodKey({ mode: "ar" }), "tutorial.proofAr");
  assert.equal(proofMethodKey({ mode: "fallback" }), "tutorial.proofFlat");
  assert.equal(proofMethodKey(null), "tutorial.proofPending");
});

test("riftGlyphMotion reserves fixed height and disables motion under reduced motion", () => {
  assert.ok(RIFT_GLYPH_HEIGHT >= 140);
  const animated = riftGlyphMotion(false);
  assert.equal(animated.loop, true);
  assert.ok(animated.duration > 0);
  const reduced = riftGlyphMotion(true);
  assert.equal(reduced.loop, false);
  assert.equal(reduced.duration, 0);
  assert.equal(reduced.minOpacity, 1);
  assert.equal(reduced.minScale, 1);
});

test("scanDesk exposes structured surface, mode and redactedKinds alongside legacy lines", async () => {
  const res = await scanDesk(createReplayLens());
  assert.equal(res.ok, true);
  assert.equal(res.surface, "desk");
  assert.equal(res.mode, "ar");
  assert.deepEqual(res.redactedKinds, ["face"]);
  assert.deepEqual(glyphSurfaceTag(res.surface, false), { key: "tutorial.glyphTag", surface: "DESK" });
  assert.deepEqual(glyphSurfaceTag(res.surface, true), { key: "tutorial.glyphLensTag", surface: "DESK" });
});

test("TutorialScreen wires RiftGlyph, quest-accepted SFX + haptic after accept succeeds, plain proof copy, and no caption text", () => {
  const src = readFileSync("apps/mobile/src/screens/TutorialScreen.tsx", "utf8");
  assert.match(src, /<RiftGlyph\b/);
  assert.match(src, /proofMethodKey\(/);
  assert.doesNotMatch(src, /variant="caption"/);
  assert.doesNotMatch(src, /lensLines/);
  const failGuard = src.indexOf("if (!res.ok) return;");
  const sfxCall = src.indexOf("play('quest-accepted'");
  const hapticCall = src.indexOf("nativeMomentHaptics.trigger");
  const transition = src.indexOf("setIndex(next);", failGuard);
  assert.ok(failGuard > 0 && sfxCall > failGuard && hapticCall > failGuard && transition > hapticCall,
    "quest-accepted SFX and haptic must fire only after acceptTutorial succeeds");
});

test("TutorialScreen frames each step in an accented SystemPanel that carries the step kicker", () => {
  const src = readFileSync("apps/mobile/src/screens/TutorialScreen.tsx", "utf8");
  const card = src.slice(src.indexOf("function AssignmentCard"), src.indexOf("export function TutorialScreen"));
  assert.match(card, /<View accessibilityLiveRegion="polite">\s*<SystemPanel kicker=\{step\.kicker\} accent>/);
  assert.match(card, /<RiftGlyph\b[\s\S]*<\/SystemPanel>/, "the glyph and step copy sit inside the panel");
  assert.doesNotMatch(src, /boxShadow|panelTag\(/, "the panel owns the glow and the kicker tag");
  const progress = src.slice(src.indexOf("function ProgressBar"), src.indexOf("function AssignmentCard"));
  assert.doesNotMatch(progress, /kicker/, "the progress bar shows only the step count");
});
