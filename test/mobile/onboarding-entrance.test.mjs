import { test } from "node:test";
import assert from "node:assert/strict";

import { entrance, stages, typedCount } from "../../apps/mobile/src/onboarding/entrance.ts";
import { motion } from "../../apps/mobile/src/theme/tokens.ts";

const end = ({ delay, duration }) => delay + duration;

test("the frame draws first, then the glow builds and the heading types, then the actions land", () => {
  const e = entrance(false);
  assert.equal(e.frame.delay, 0);
  assert.ok(e.glow.delay >= end(e.frame) && e.heading.delay >= end(e.frame));
  assert.ok(e.actions.delay >= end(e.heading));
});

test("the whole entrance finishes inside 1.2 seconds, so nobody waits for the primary", () => {
  assert.ok(Math.max(...stages.map((s) => end(entrance(false)[s]))) <= 1200);
});

test("reduced motion has no staging: no delays, nothing longer than a short fade", () => {
  for (const s of stages) {
    assert.equal(entrance(true)[s].delay, 0, s);
    assert.ok(entrance(true)[s].duration <= motion.duration.fast, s);
  }
  assert.equal(entrance(true).frame.duration, 0);
});

test("typing starts empty, only grows, and ends on the whole heading", () => {
  const text = "Real chores. Real proof.";
  const counts = [-1, 0, 0.25, 0.5, 0.75, 1, 2].map((p) => typedCount(text, p));
  assert.deepEqual(counts, [...counts].sort((a, b) => a - b));
  assert.equal(counts[0], 0);
  assert.equal(counts.at(-1), text.length);
});
