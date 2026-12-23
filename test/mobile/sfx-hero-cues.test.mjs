import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HERO_CUES, renderHero } from "../../scripts/audio/cues-v2.mjs";
import { PEAK } from "../../scripts/audio/dsp.mjs";

const HEROES = { "system-open": [1.2, 1.8], "rift-open": [3, 3.6], "rank-up": [3, 3.6] };

test("hero cue WAVs are 48 kHz stereo 16-bit with the designed lengths", () => {
  for (const [cue, [min, max]] of Object.entries(HEROES)) {
    const wav = readFileSync(`apps/mobile/assets/sfx/${cue}.wav`);
    assert.equal(wav.readUInt16LE(22), 2, `${cue} channels`);
    assert.equal(wav.readUInt32LE(24), 48000, `${cue} rate`);
    const seconds = wav.readUInt32LE(40) / 4 / 48000;
    assert.ok(seconds >= min && seconds <= max, `${cue} ${seconds}s`);
  }
});

test("hero cues peak at -1 dBFS, start and end silent, and are wide stereo", () => {
  assert.deepEqual(Object.keys(HERO_CUES).sort(), Object.keys(HEROES).sort());
  for (const cue of Object.keys(HEROES)) {
    const x = renderHero(cue), n = x.length / 2;
    const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(Math.abs(peak - PEAK) < 1e-6, `${cue} peak ${peak}`);
    assert.ok(Math.abs(x[0]) + Math.abs(x[1]) + Math.abs(x[2 * n - 1]) + Math.abs(x[2 * n - 2]) < 1e-3, `${cue} clicks`);
    let side = 0, mid = 0;
    for (let i = 0; i < n; i++) { side += (x[2 * i] - x[2 * i + 1]) ** 2; mid += (x[2 * i] + x[2 * i + 1]) ** 2; }
    assert.ok(side > 0.02 * mid, `${cue} is near-mono (side/mid ${side / mid})`);
  }
});

test("hero cues have a decaying reverb tail, not a hard stop", () => {
  for (const cue of Object.keys(HEROES)) {
    const x = renderHero(cue), n = x.length / 2, at = (s) => Math.abs(x[2 * Math.floor(s * 48000)]);
    let tail = 0;
    for (let i = Math.floor(n * 0.8); i < Math.floor(n * 0.9); i++) tail = Math.max(tail, Math.abs(x[2 * i]));
    assert.ok(tail > 0.002 && tail < 0.5, `${cue} tail ${tail}`);
    assert.ok(at(0) === 0);
  }
});
