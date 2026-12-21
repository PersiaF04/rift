import { test } from "node:test";
import assert from "node:assert/strict";

import { SURFACES } from "../../apps/mobile/src/lens/scene.ts";
import { createSceneTracker, FRAME_BUDGET_MS, TARGET_FPS } from "../../apps/mobile/src/lens/sceneRunner.ts";

const dummyFrame = { id: "f", width: 4, height: 4, rgba: new Uint8ClampedArray(64), capturedAt: "2026-12-21T12:00:00Z" };

function fakeResult(winner, confidence, elapsedMs = 20) {
  const rest = (1 - confidence) / (SURFACES.length - 1);
  const scores = SURFACES
    .map((surface) => ({ surface, confidence: surface === winner ? confidence : rest }))
    .sort((a, b) => b.confidence - a.confidence);
  return { surface: winner, confidence, scores, elapsedMs };
}

test("EMA smoothing absorbs a single noisy frame and converges on a genuine scene change", async () => {
  const sequence = [
    fakeResult("desk", 0.9),
    fakeResult("desk", 0.9),
    fakeResult("sink", 0.7), // single noisy glitch
    fakeResult("desk", 0.9),
    fakeResult("bed", 0.95),
    fakeResult("bed", 0.95),
    fakeResult("bed", 0.95),
  ];
  let idx = 0;
  const tracker = createSceneTracker({ classify: () => sequence[idx++], alpha: 0.4 });
  assert.equal((await tracker.process(dummyFrame)).surface, "desk");
  assert.equal((await tracker.process(dummyFrame)).surface, "desk");
  assert.equal((await tracker.process(dummyFrame)).surface, "desk", "single glitch should not flip surface");
  assert.equal((await tracker.process(dummyFrame)).surface, "desk");
  await tracker.process(dummyFrame);
  await tracker.process(dummyFrame);
  const final = await tracker.process(dummyFrame);
  assert.equal(final.surface, "bed", "sustained frames converge to the new surface");
  assert.equal(final.frames, 7);
});

test("tracks rolling FPS against the 15 fps budget and flags slow frames", async () => {
  assert.equal(TARGET_FPS, 15);
  const fast = createSceneTracker({ classify: () => fakeResult("floor", 0.85, 25), windowSize: 4 });
  const r1 = await fast.process(dummyFrame);
  assert.equal(r1.meetsFpsTarget, true);
  assert.equal(r1.fps, 40);

  const slow = createSceneTracker({ classify: () => fakeResult("floor", 0.85, FRAME_BUDGET_MS + 10), windowSize: 4 });
  const r2 = await slow.process(dummyFrame);
  assert.equal(r2.meetsFpsTarget, false);
  assert.ok(r2.fps < TARGET_FPS);
});

test("invalid frames return null without corrupting EMA state, and reset clears history", async () => {
  const outputs = [
    fakeResult("shelf", 0.9, 10),
    { surface: null, confidence: 0, scores: [], elapsedMs: 1 },
    fakeResult("shelf", 0.9, 10),
  ];
  let i = 0;
  const tracker = createSceneTracker({ classify: () => outputs[i++] });
  assert.equal((await tracker.process(dummyFrame)).surface, "shelf");
  const bad = await tracker.process(dummyFrame);
  assert.equal(bad.surface, null);
  assert.equal(bad.frames, 1);
  assert.equal((await tracker.process(dummyFrame)).surface, "shelf");
  tracker.reset();
  i = 0;
  const afterReset = await tracker.process(dummyFrame);
  assert.equal(afterReset.frames, 1);
});
