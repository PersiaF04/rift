import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("RiftOpenAlert and RankUpCeremony use signature specs, reduced motion, and zero-shift transforms", () => {
  const rift = readFileSync("apps/mobile/src/moments/RiftOpenAlert.tsx", "utf8");
  const rank = readFileSync("apps/mobile/src/moments/RankUpCeremony.tsx", "utf8");
  assert.match(rift, /riftOpeningSpec/);
  assert.match(rift, /useReducedMotion\(\)/);
  assert.match(rank, /rankUpSpec/);
  assert.match(rank, /rollupStats/);
  assert.match(rank, /useReducedMotion\(\)/);
  for (const src of [rift, rank]) {
    assert.doesNotMatch(src, /\b(height|width|margin\w*|padding\w*):\s*new Animated/);
  }
});

test("RootNavigator wires RiftWindow (S4) and RankUp (S9) to the ceremony screens", () => {
  const nav = readFileSync("apps/mobile/src/navigation/RootNavigator.tsx", "utf8");
  assert.match(nav, /RiftWindow:\s*RiftWindowScreen/);
  assert.match(nav, /RankUp:\s*RankUpScreen/);
});
