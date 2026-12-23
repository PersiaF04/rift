import { test } from "node:test";
import assert from "node:assert/strict";

import { classifyScene, DEFAULT_MIN_CONFIDENCE, extractFeatures, SURFACES } from "../../apps/mobile/src/lens/scene.ts";

function makeFrame(width, height, paint) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x / width, y / height);
      const i = (y * width + x) * 4;
      rgba[i] = Math.max(0, Math.min(255, Math.round(r)));
      rgba[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
      rgba[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
      rgba[i + 3] = 255;
    }
  }
  return { id: "test-frame", width, height, rgba, capturedAt: "2026-12-21T12:00:00Z" };
}

const scenes = {
  desk: (u, v) => (v < 0.35 ? [95, 98, 108] : v < 0.65 ? (Math.floor(u * 6) % 2 ? [150, 120, 90] : [75, 80, 95]) : [188, 148, 104]),
  sink: (u, v) => (v < 0.3 ? [155, 165, 175] : (u > 0.2 && u < 0.8 && v < 0.78) ? [232, 238, 245] : [160, 172, 185]),
  floor: (u, v) => { const plank = Math.floor(v * 8) % 2 ? 8 : -8; return [142 + plank, 122 + plank, 98 + plank]; },
  bed: (u, v) => (v < 0.3 ? [95, 90, 96] : [118 + Math.sin(u * 12) * 14, 152 + Math.cos(v * 8) * 12, 198]),
  shelf: (u, v) => {
    if (Math.floor(v * 16) % 4 === 0) return [85, 62, 42];
    const palette = [[205, 72, 62], [65, 145, 200], [220, 185, 70], [80, 165, 95]];
    return palette[Math.floor(u * 12) % palette.length];
  },
};

test("invalid and blank frames fail closed with null surface", () => {
  const empty = { id: "bad", width: 0, height: 0, rgba: new Uint8ClampedArray(0), capturedAt: "2026-12-21T12:00:00Z" };
  assert.equal(classifyScene(empty).surface, null);
  assert.equal(classifyScene(empty).confidence, 0);
  const truncated = { id: "bad2", width: 16, height: 16, rgba: new Uint8ClampedArray(10), capturedAt: "2026-12-21T12:00:00Z" };
  assert.equal(classifyScene(truncated).surface, null);
  const blank = makeFrame(64, 48, () => [30, 30, 30]);
  const res = classifyScene(blank);
  assert.equal(res.surface, null);
  assert.ok(res.confidence < DEFAULT_MIN_CONFIDENCE);
});

test("classifies all five room surfaces with sorted calibrated confidence scores", () => {
  for (const expected of SURFACES) {
    const pred = classifyScene(makeFrame(64, 48, scenes[expected]));
    assert.equal(pred.surface, expected, `expected ${expected}, got ${pred.surface} (${JSON.stringify(pred.scores)})`);
    assert.ok(pred.confidence >= DEFAULT_MIN_CONFIDENCE && pred.confidence <= 1);
    assert.equal(pred.scores.length, SURFACES.length);
    const total = pred.scores.reduce((s, x) => s + x.confidence, 0);
    assert.ok(Math.abs(total - 1) < 1e-6, `scores sum to ${total}`);
    for (let i = 1; i < pred.scores.length; i++) {
      assert.ok(pred.scores[i - 1].confidence >= pred.scores[i].confidence);
    }
  }
});

test("minConfidence threshold suppresses low-confidence predictions", () => {
  const pred = classifyScene(makeFrame(64, 48, scenes.desk), { minConfidence: 0.9999 });
  assert.equal(pred.surface, null);
  assert.ok(pred.confidence > 0 && pred.confidence < 0.9999);
});

test("inference stays well inside the 15 fps frame budget even on 720p frames", () => {
  const hd = makeFrame(1280, 720, scenes.desk);
  const pred = classifyScene(hd);
  assert.equal(pred.surface, "desk");
  assert.ok(pred.elapsedMs < 1000 / 15, `expected < 66.7ms, got ${pred.elapsedMs.toFixed(2)}ms`);
});

test("a flat frame scores every surface evenly and extractFeatures averages the three bands", () => {
  const blank = classifyScene(makeFrame(32, 32, () => [30, 30, 30]));
  assert.equal(blank.confidence, 1 / SURFACES.length);
  assert.ok(blank.scores.every((s) => s.confidence === 1 / SURFACES.length));
  // Top 5 grid rows white, rows 5-10 black, rows 11-15 white: band luminance is [1, 0, 1].
  const banded = extractFeatures(makeFrame(16, 16, (_u, v) => (v < 5 / 16 || v >= 11 / 16 ? [255, 255, 255] : [0, 0, 0])));
  assert.deepEqual(banded.features.slice(0, 3).map((x) => Math.round(x * 1000) / 1000), [1, 0, 1]);
  assert.equal(banded.structured, true);
});
