import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import { evaluateSceneFixtures } from "../../scripts/perf/scene-eval.ts";

test("50-fixture scene evaluation meets accuracy floor and 15 fps budget", () => {
  const report = evaluateSceneFixtures(undefined, 320, 240);
  assert.equal(report.total, 50);
  assert.ok(report.accuracy >= 0.9, `expected >= 90% accuracy, got ${(report.accuracy * 100).toFixed(1)}%`);
  for (const s of report.perSurface) {
    assert.equal(s.total, 10);
    assert.ok(s.accuracy >= 0.8, `${s.surface} accuracy ${(s.accuracy * 100).toFixed(1)}% below 80%`);
  }
  assert.equal(report.meetsFpsTarget, true, `avgFrameMs ${report.avgFrameMs}ms exceeded 15 fps budget`);
});

test("720p frames stay within the 15 fps budget and docs/perf records the report", () => {
  const hd = evaluateSceneFixtures(undefined, 1280, 720);
  assert.equal(hd.meetsFpsTarget, true);
  assert.ok(existsSync("docs/perf/scene-understanding.md"));
  const doc = readFileSync("docs/perf/scene-understanding.md", "utf8");
  assert.match(doc, /49 \/ 50/);
  assert.match(doc, /15 fps/);
});

test('evaluateSceneFixtures reports p95 and a non-negative fps on an empty set', () => {
  const empty = evaluateSceneFixtures([]);
  assert.deepEqual([empty.total, empty.correct, empty.accuracy, empty.avgFrameMs, empty.p95FrameMs, empty.misses.length], [0, 0, 0, 0, 0, 0]);
  assert.equal(empty.fps, Number.POSITIVE_INFINITY);
});
