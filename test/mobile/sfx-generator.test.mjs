import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CUES, synthesiseCue } from "../../scripts/audio/make-sfx.mjs";

const DIR = "apps/mobile/assets/sfx";
const REQUIRED = ["system-open", "notice-alert", "quest-accepted", "proof-accepted", "proof-rejected", "rift-open", "rank-up", "stat-up", "button-tap"];

test("all 9 Manhwa System cues render as valid non-silent WAV + M4A files", () => {
  for (const cue of REQUIRED) {
    assert.ok(CUES[cue], `missing ${cue}`);
    const wav = readFileSync(join(DIR, `${cue}.wav`));
    assert.equal(wav.subarray(0, 4).toString("ascii"), "RIFF", cue);
    assert.equal(wav.subarray(8, 12).toString("ascii"), "WAVE", cue);
    assert.equal(wav.subarray(36, 40).toString("ascii"), "data", cue);
    assert.ok(wav.subarray(44).some((b) => b !== 0), `${cue} silent`);
    assert.ok(existsSync(join(DIR, `${cue}.m4a`)), `missing ${cue}.m4a`);
  }
});

test("synthesised cues are deterministic and normalised below clipping", () => {
  for (const cue of REQUIRED) {
    const a = synthesiseCue(cue);
    assert.deepEqual(a, synthesiseCue(cue), `${cue} not deterministic`);
    const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(peak > 0.2 && peak <= 0.9, `${cue} peak ${peak}`);
  }
});
