import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("RiftOpening, ProofSeal and RankUpCeremony use signature specs, timeline playback, reduced motion, and zero-shift transforms", () => {
  const rift = readFileSync("apps/mobile/src/moments/RiftOpenAlert.tsx", "utf8");
  const seal = readFileSync("apps/mobile/src/moments/ProofSeal.tsx", "utf8");
  const rank = readFileSync("apps/mobile/src/moments/RankUpCeremony.tsx", "utf8");
  const timeline = readFileSync("apps/mobile/src/moments/useMomentTimeline.ts", "utf8");
  assert.match(rift, /riftOpeningSpec/);
  assert.match(rift, /export \{ RiftOpenAlert as RiftOpening \}/);
  assert.match(seal, /proofSealSpec/);
  assert.match(rank, /rankUpSpec/);
  assert.match(rank, /rollupStats/);
  assert.match(rank, /rollupProgress\(spec, frame\.id, fraction\)/);
  assert.doesNotMatch(rank, /onComplete: \(\) => setProgress\(1\)/);
  assert.match(timeline, /spec\.frames/);
  assert.match(timeline, /refs\.current\.feedback\?\.onFrame/);
  for (const src of [rift, seal, rank]) {
    assert.match(src, /useReducedMotion\(\)/);
    assert.match(src, /useMomentTimeline/);
    assert.doesNotMatch(src, /\b(height|width|margin\w*|padding\w*):\s*new Animated/);
  }
});

test("ResultScreen wires ProofSeal and gallery renders all three signature moment specimens", () => {
  const result = readFileSync("apps/mobile/src/screens/ResultScreen.tsx", "utf8");
  const gallery = readFileSync("apps/mobile/src/ui/gallery.tsx", "utf8");
  assert.match(result, /<ProofSeal\b/);
  for (const tag of ["<RiftOpening", "<ProofSeal", "<RankUpCeremony"]) {
    assert.ok(gallery.includes(tag), `gallery.tsx missing ${tag}`);
  }
});

test("RootNavigator wires RiftWindow (S4) and RankUp (S9) to the ceremony screens", () => {
  const nav = readFileSync("apps/mobile/src/navigation/RootNavigator.tsx", "utf8");
  assert.match(nav, /RiftWindow:\s*RiftWindowScreen/);
  assert.match(nav, /RankUp:\s*RankUpScreen/);
});
