import { test } from "node:test";
import assert from "node:assert/strict";

import { proofSealSpec, rankUpSpec, riftOpeningSpec } from "../../apps/mobile/src/moments/specs.ts";
import { createMomentFeedback, rollupProgress, rollupStats } from "../../apps/mobile/src/moments/playback.ts";

const allSpecs = (reduced) => [riftOpeningSpec("desk", reduced), proofSealSpec(40, reduced), rankUpSpec("E", "D", reduced)];

test("every signature moment has a contiguous timeline and captions for every sound cue", () => {
  for (const spec of [...allSpecs(false), ...allSpecs(true)]) {
    let cursor = 0;
    for (const frame of spec.frames) {
      assert.equal(frame.atMs, cursor, `${spec.kind}:${frame.id}`);
      assert.ok(frame.durationMs > 0);
      if (frame.sound) assert.ok(frame.caption.length > 0, `${spec.kind}:${frame.id} needs caption`);
      cursor += frame.durationMs;
    }
    assert.equal(spec.totalMs, cursor, spec.kind);
  }
});

test("full motion moments carry their signature beats, impact lettering, sound and haptics", () => {
  const rift = riftOpeningSpec("sink", false);
  assert.deepEqual(rift.frames.map((f) => f.id), ["anchor", "crack", "window"]);
  assert.match(rift.frames[0].caption, /sink/);

  const seal = proofSealSpec(65, false);
  assert.deepEqual(seal.frames.map((f) => f.id), ["impact", "lettering", "settle"]);
  assert.equal(seal.frames[0].impactText, "SEALED");
  assert.equal(seal.frames[1].impactText, "+65 XP");

  const rank = rankUpSpec("C", "B", false);
  assert.deepEqual(rank.frames.map((f) => f.id), ["beat", "reveal", "rollup", "sting"]);
  assert.equal(rank.frames[1].impactText, "RANK B");
});

test("reduced-motion versions cross-fade without travel or scale and keep captions", () => {
  for (const spec of allSpecs(true)) {
    assert.equal(spec.reducedMotion, true);
    assert.equal(spec.frames.length, 1, spec.kind);
    const [frame] = spec.frames;
    assert.equal(frame.from.opacity, 0);
    assert.equal(frame.to.opacity, 1);
    for (const pose of [frame.from, frame.to]) {
      assert.equal(pose.translateY, 0, spec.kind);
      assert.equal(pose.scale, 1, spec.kind);
    }
    assert.ok(frame.caption.length > 0);
  }
});

test("rollupStats interpolates smoothly, clamps bounds, and snaps under reduced motion", () => {
  const before = { order: 10, focus: 4 }, after = { order: 20, focus: 8 };
  assert.deepEqual(rollupStats(before, after, 0.5, false), [
    { stat: "focus", from: 4, to: 8, current: 6 },
    { stat: "order", from: 10, to: 20, current: 15 },
  ]);
  assert.equal(rollupStats(before, after, -1, false)[0].current, 4);
  assert.equal(rollupStats(before, after, 2, false)[0].current, 8);
  assert.deepEqual(rollupStats(before, after, 0, true), [
    { stat: "focus", from: 4, to: 8, current: 8 },
    { stat: "order", from: 10, to: 20, current: 20 },
  ]);
});

test("moment feedback dispatches sound and haptics, respects mute flags, and returns captions", () => {
  const calls = [];
  const ports = { sound: { play: (cue) => calls.push(["sound", cue]) }, haptics: { trigger: (p) => calls.push(["haptics", p]) } };
  const [impact] = proofSealSpec(30, false).frames;
  assert.equal(createMomentFeedback(ports).onFrame(impact), "Proof sealed, +30 XP");
  assert.deepEqual(calls, [["sound", "seal.impact"], ["haptics", "heavy"]]);
  calls.length = 0;
  createMomentFeedback({ ...ports, muted: true }).onFrame(impact);
  createMomentFeedback({ ...ports, systemMuted: true }).onFrame(impact);
  assert.deepEqual(calls, [["haptics", "heavy"], ["haptics", "heavy"]]);
  assert.doesNotThrow(() => createMomentFeedback().onFrame(impact));
});

test("rollupProgress holds stats before the rollup frame, follows it during, and settles after", () => {
  const spec = rankUpSpec("E", "D", false);
  assert.equal(rollupProgress(spec, "beat", 0.9), 0);
  assert.equal(rollupProgress(spec, "reveal", 1), 0);
  assert.equal(rollupProgress(spec, "rollup", 0), 0);
  assert.equal(rollupProgress(spec, "rollup", 0.4), 0.4);
  assert.equal(rollupProgress(spec, "rollup", 1.5), 1);
  assert.equal(rollupProgress(spec, "sting", 0), 1);
  const mid = rollupStats({ order: 4 }, { order: 7 }, rollupProgress(spec, "rollup", 0.5), false);
  assert.equal(mid[0].current, 6);
});

test("rollupProgress is settled for a reduced-motion spec that has no rollup frame", () => {
  const spec = rankUpSpec("E", "D", true);
  assert.equal(rollupProgress(spec, spec.frames[0].id, 0), 1);
});
