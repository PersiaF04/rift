import { test } from "node:test";
import assert from "node:assert/strict";

import { SURFACES } from "../../apps/mobile/src/lens/scene.ts";
import { loadSceneFixtures, renderSceneFixture } from "../../scripts/perf/scene-fixtures.ts";

test("committed room scene fixture set has 50 labelled photos balanced across all 5 surfaces", () => {
  const fixtures = loadSceneFixtures();
  assert.equal(fixtures.length, 50);
  const counts = Object.fromEntries(SURFACES.map((s) => [s, 0]));
  for (const f of fixtures) {
    counts[f.surface]++;
    assert.equal(f.scope, "synthetic");
  }
  for (const s of SURFACES) assert.equal(counts[s], 10, `${s} should have 10 fixtures`);
});

test("renderSceneFixture produces deterministic RGBA frames matching the requested size", () => {
  const [first] = loadSceneFixtures();
  const a = renderSceneFixture(first, 64, 48);
  const b = renderSceneFixture(first, 64, 48);
  assert.equal(a.id, first.id);
  assert.equal(a.rgba.length, 64 * 48 * 4);
  assert.deepEqual(a.rgba, b.rgba);
});
