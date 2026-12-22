import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cases = [
  ["apps/mobile/src/ui/Button.tsx", ["button-tap"]],
  ["apps/mobile/src/screens/WelcomeScreen.tsx", ["system-open"]],
  ["apps/mobile/src/ui/SystemAlert.tsx", ["notice-alert"]],
  ["apps/mobile/src/system-window/SystemWindow.tsx", ["system-open"]],
  ["apps/mobile/src/moments/RiftOpenAlert.tsx", ["rift-open", "quest-accepted"]],
  ["apps/mobile/src/moments/RankUpCeremony.tsx", ["rank-up", "stat-up"]],
  ["apps/mobile/src/screens/ProofCaptureScreen.tsx", ["proof-accepted", "proof-rejected"]],
  ["apps/mobile/src/screens/ResultScreen.tsx", ["proof-accepted", "proof-rejected"]],
  ["apps/mobile/src/screens/TutorialScreen.tsx", ["quest-accepted"]],
];

test("all required Manhwa System screens and PrimaryButton wire their SFX cues via useSfx", () => {
  for (const [file, cues] of cases) {
    const src = readFileSync(file, "utf8");
    assert.match(src, /useSfx\(/, `${file} missing useSfx()`);
    for (const cue of cues) assert.ok(src.includes(`'${cue}'`) || src.includes(`"${cue}"`), `${file} missing cue ${cue}`);
  }
});
