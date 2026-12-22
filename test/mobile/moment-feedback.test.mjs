import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { proofSealSpec, rankUpSpec, riftOpeningSpec } from "../../apps/mobile/src/moments/specs.ts";
import { createMomentFeedback } from "../../apps/mobile/src/moments/playback.ts";

function run(spec, options = {}) {
  const sounds = [], haptics = [];
  const fb = createMomentFeedback({ sound: { play: (c) => sounds.push(c) }, haptics: { trigger: (h) => haptics.push(h) }, ...options });
  for (const frame of spec.frames) fb.onFrame(frame);
  return { sounds, haptics };
}

test("full-motion moments fire each frame's cue and haptic once, in order", () => {
  assert.deepEqual(run(riftOpeningSpec("desk", false)), { sounds: ["rift.anchor", "rift.crack", "rift.window"], haptics: ["light", "medium", "heavy"] });
  assert.deepEqual(run(proofSealSpec(40, false)), { sounds: ["seal.impact", "seal.settle"], haptics: ["heavy", "success"] });
  assert.deepEqual(run(rankUpSpec("E", "D", false)).sounds, ["rank.beat", "rank.reveal", "rank.rollup", "rank.sting"]);
});

test("reduced-motion moments fire exactly one cue and one haptic", () => {
  for (const spec of [riftOpeningSpec("desk", true), proofSealSpec(40, true), rankUpSpec("E", "D", true)]) {
    const { sounds, haptics } = run(spec);
    assert.equal(sounds.length, 1, spec.kind);
    assert.equal(haptics.length, 1, spec.kind);
  }
});

test("mute and system mute silence sound but keep haptics", () => {
  for (const opt of [{ muted: true }, { systemMuted: true }]) {
    const { sounds, haptics } = run(riftOpeningSpec("desk", false), opt);
    assert.deepEqual(sounds, []);
    assert.equal(haptics.length, 3);
  }
});

test("a mute applied mid-playback silences later frames only", () => {
  const sounds = [];
  const spec = riftOpeningSpec("desk", false);
  const sound = { play: (c) => sounds.push(c) };
  createMomentFeedback({ sound }).onFrame(spec.frames[0]);
  createMomentFeedback({ sound, muted: true }).onFrame(spec.frames[1]);
  assert.deepEqual(sounds, ["rift.anchor"]);
});

test("the moment components leave their cues to the frames: no direct play() of them", () => {
  const dir = "apps/mobile/src/moments/";
  for (const f of ["RiftOpenAlert", "RankUpCeremony", "ProofSeal"]) {
    const src = readFileSync(`${dir}${f}.tsx`, "utf8");
    assert.doesNotMatch(src, /\bplay\(/, f);
    assert.match(src, /useMomentFeedback\(\)/, f);
  }
  const result = readFileSync("apps/mobile/src/screens/ResultScreen.tsx", "utf8");
  assert.doesNotMatch(result, /play\('proof-accepted'\)/);
});
