import { test } from "node:test";
import assert from "node:assert/strict";
import { SR, sine, saw, sawStack, fm, noise, biquad, glide } from "../../scripts/audio/dsp.mjs";

const rms = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test("oscillators are deterministic, bounded and at 48 kHz", () => {
  assert.equal(SR, 48000);
  for (const x of [sine(0.1, 440), saw(0.1, 220), fm(0.1, 880, 3.5, 2), noise(0.1, 3)]) {
    assert.equal(x.length, 4800);
    assert.ok(peak(x) <= 1.1 && rms(x) > 0.1);
  }
  assert.deepEqual(noise(0.05, 9), noise(0.05, 9));
  assert.notDeepEqual(noise(0.05, 9), noise(0.05, 10));
  assert.equal(glide(100, 400, 0.5), 200);
});

test("detuned saw stack is wide stereo (L and R differ)", () => {
  const [L, R] = sawStack(0.1, 110, { voices: 5, seed: 2 });
  const diff = rms(L.map((v, i) => v - R[i]));
  assert.ok(diff > 0.1 * rms(L), `side energy ${diff}`);
});

test("biquad lowpass passes lows and cuts highs; highpass does the reverse", () => {
  const low = sine(0.2, 200), high = sine(0.2, 8000);
  assert.ok(rms(biquad(low, "lp", 1000)) > 0.6 && rms(biquad(high, "lp", 1000)) < 0.02);
  assert.ok(rms(biquad(high, "hp", 1000)) > 0.6 && rms(biquad(low, "hp", 1000)) < 0.05);
  assert.ok(rms(biquad(sine(0.2, 2000), "bp", 2000, 4)) > 0.6);
});
