import { test } from "node:test";
import assert from "node:assert/strict";

import { windowMotion } from "../../apps/mobile/src/system-window/motion.ts";
import { createFeedback } from "../../apps/mobile/src/system-window/feedback.ts";

const phases = ["enter", "idle", "dismiss"];

test("full motion travels in, loops while idle and leaves hidden", () => {
  const enter = windowMotion("enter", false);
  assert.equal(enter.from.opacity, 0);
  assert.ok(enter.from.translateY > 0 && enter.from.scale < 1);
  assert.deepEqual(enter.to, { opacity: 1, translateY: 0, scale: 1 });
  assert.equal(windowMotion("idle", false).loop, true);
  assert.equal(windowMotion("dismiss", false).to.opacity, 0);
});

test("reduced motion never moves, scales or loops", () => {
  for (const phase of phases) {
    const spec = windowMotion(phase, true);
    for (const pose of [spec.from, spec.to]) {
      assert.equal(pose.translateY, 0, phase);
      assert.equal(pose.scale, 1, phase);
    }
    assert.equal(spec.loop, false, phase);
  }
  assert.equal(windowMotion("enter", true).from.opacity, 0);
  assert.equal(windowMotion("dismiss", true).to.opacity, 0);
});

const recorder = () => {
  const calls = [];
  return {
    calls,
    sound: { play: (cue) => calls.push(["sound", cue]) },
    haptics: { impact: (cue) => calls.push(["haptics", cue]) },
  };
};

test("feedback plays a cue on enter and dismiss, nothing while idle", () => {
  const r = recorder();
  const feedback = createFeedback(r);
  for (const phase of phases) feedback.onPhase(phase);
  assert.deepEqual(r.calls, [
    ["sound", "window.enter"], ["haptics", "window.enter"],
    ["sound", "window.dismiss"], ["haptics", "window.dismiss"],
  ]);
});

test("muted feedback skips sound but keeps haptics", () => {
  const r = recorder();
  createFeedback({ ...r, muted: true }).onPhase("enter");
  assert.deepEqual(r.calls, [["haptics", "window.enter"]]);
});

test("feedback defaults to silent stubs", () => {
  assert.doesNotThrow(() => createFeedback().onPhase("enter"));
});
