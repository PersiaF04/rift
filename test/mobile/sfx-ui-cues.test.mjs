import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { UI_CUES, renderUi } from "../../scripts/audio/cues-v2-ui.mjs";
import { PEAK } from "../../scripts/audio/dsp.mjs";

// #470 spec lengths (seconds), with room for the reverb tail.
const UI = { "notice-alert": [0.7, 1], "quest-accepted": [0.9, 1.25], "proof-accepted": [0.8, 1.1], "proof-rejected": [0.5, 0.75], "stat-up": [0.6, 0.85], "button-tap": [0.06, 0.1] };
const mono = (x) => Float32Array.from({ length: x.length / 2 }, (_, i) => (x[2 * i] + x[2 * i + 1]) / 2);
const brightness = (m) => {
  // Zero-crossing rate is a cheap brightness proxy: bright cues cross far more often than dark ones.
  let z = 0;
  for (let i = 1; i < m.length; i++) if ((m[i - 1] < 0) !== (m[i] < 0)) z++;
  return (z / m.length) * 24000;
};

test("UI cue WAVs are 48 kHz stereo 16-bit with the designed lengths", () => {
  assert.deepEqual(Object.keys(UI_CUES).sort(), Object.keys(UI).sort());
  for (const [cue, [min, max]] of Object.entries(UI)) {
    const wav = readFileSync(`apps/mobile/assets/sfx/${cue}.wav`);
    assert.equal(wav.readUInt16LE(22), 2, `${cue} channels`);
    assert.equal(wav.readUInt32LE(24), 48000, `${cue} rate`);
    const seconds = wav.readUInt32LE(40) / 4 / 48000;
    assert.ok(seconds >= min && seconds <= max, `${cue} ${seconds}s`);
  }
});

test("UI cues peak at -1 dBFS and start and end silent", () => {
  for (const cue of Object.keys(UI)) {
    const x = renderUi(cue), n = x.length / 2;
    const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(Math.abs(peak - PEAK) < 1e-6, `${cue} peak ${peak}`);
    assert.ok(Math.abs(x[0]) + Math.abs(x[1]) + Math.abs(x[2 * n - 1]) + Math.abs(x[2 * n - 2]) < 1e-3, `${cue} clicks`);
  }
});

test("cues in the reverb are wide stereo; the button tap stays centred and dry", () => {
  for (const cue of Object.keys(UI)) {
    const x = renderUi(cue);
    let side = 0, mid = 0;
    for (let i = 0; i < x.length; i += 2) { side += (x[i] - x[i + 1]) ** 2; mid += (x[i] + x[i + 1]) ** 2; }
    if (cue === "button-tap") assert.ok(side < 0.05 * mid, `tap side/mid ${side / mid}`);
    else assert.ok(side > 0.02 * mid, `${cue} is near-mono (side/mid ${side / mid})`);
  }
});

test("the rejected cue is dark and the confirm cues are bright", () => {
  const dark = brightness(mono(renderUi("proof-rejected")));
  for (const cue of ["notice-alert", "proof-accepted", "stat-up", "button-tap"]) {
    const bright = brightness(mono(renderUi(cue)));
    assert.ok(bright > 4 * dark, `${cue} ${bright} Hz vs rejected ${dark} Hz`);
  }
});
