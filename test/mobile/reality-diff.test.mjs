import { test } from "node:test";
import assert from "node:assert/strict";

import { createDiffFeedback, diffMotion, nextDiffPhase } from "../../apps/mobile/src/reality-diff/sequence.ts";

const phases = ["before", "wipe", "seal", "settled"];

test("reality diff walks before -> wipe -> seal -> settled, supports skip and replay", () => {
  let phase = "before";
  const seen = [phase];
  for (let i = 0; i < 4; i++) seen.push((phase = nextDiffPhase(phase, "advance")));
  assert.deepEqual(seen, ["before", "wipe", "seal", "settled", "settled"]);
  assert.equal(nextDiffPhase("wipe", "skip"), "settled");
  assert.equal(nextDiffPhase("settled", "play"), "before");
});

test("full motion sweeps the wipe divider and seals with a scale beat", () => {
  const wipe = diffMotion("wipe", false);
  const seal = diffMotion("seal", false);
  assert.equal(diffMotion("before", false).from.reveal, 0);
  assert.ok(wipe.from.reveal === 0 && wipe.to.reveal === 1 && wipe.duration > 0);
  assert.ok(seal.from.scale > 1 && seal.to.scale === 1 && seal.from.stampOpacity === 0 && seal.to.stampOpacity === 1);
  assert.equal(diffMotion("settled", false).duration, 0);
  assert.equal(diffMotion("settled", false).cue, null);
});

test("reduced motion never slides the divider or scales, and cross-fades faster", () => {
  let fullMs = 0, reducedMs = 0;
  for (const phase of phases) {
    const f = diffMotion(phase, false), r = diffMotion(phase, true);
    fullMs += f.duration;
    reducedMs += r.duration;
    assert.equal(r.from.reveal, r.to.reveal, `${phase} must not slide`);
    assert.equal(r.from.scale, 1, `${phase} must not scale`);
    assert.equal(r.to.scale, 1, `${phase} must not scale`);
  }
  const wipe = diffMotion("wipe", true);
  assert.ok(wipe.from.afterOpacity === 0 && wipe.to.afterOpacity === 1 && reducedMs < fullMs);
});

test("feedback fires sound and tiered haptics per beat, respects mute, and pairs every cue with caption text", () => {
  const calls = [];
  const ports = { sound: { play: (c) => calls.push(["sound", c]) }, haptics: { impact: (c, s) => calls.push(["haptics", c, s]) } };
  const feedback = createDiffFeedback(ports);
  for (const phase of phases) {
    feedback.onPhase(phase);
    const spec = diffMotion(phase, false);
    if (spec.cue) assert.ok(spec.caption.length > 0, `${phase} caption`);
  }
  assert.deepEqual(calls, [
    ["sound", "diff.before"], ["haptics", "diff.before", "light"],
    ["sound", "diff.wipe"], ["haptics", "diff.wipe", "medium"],
    ["sound", "diff.seal"], ["haptics", "diff.seal", "heavy"],
  ]);
  calls.length = 0;
  createDiffFeedback({ ...ports, muted: true }).onPhase("seal");
  assert.deepEqual(calls, [["haptics", "diff.seal", "heavy"]]);
  assert.doesNotThrow(() => createDiffFeedback().onPhase("before"));
});
