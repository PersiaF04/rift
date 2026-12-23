import { test } from "node:test";
import assert from "node:assert/strict";
import { SR, PEAK, sine, mixInto } from "../../scripts/audio/dsp.mjs";
import { convolve, impulse, delay, master, softLimit, encodeWav } from "../../scripts/audio/space.mjs";

const rms = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test("FFT convolution matches direct convolution", () => {
  const x = Float32Array.from([1, 2, 3, 0, -1]), h = Float32Array.from([0.5, -1, 0.25]);
  const direct = new Array(7).fill(0);
  x.forEach((xv, i) => h.forEach((hv, j) => { direct[i + j] += xv * hv; }));
  convolve(x, h).forEach((v, i) => assert.ok(Math.abs(v - direct[i]) < 1e-5, `${i}: ${v} vs ${direct[i]}`));
});

test("reverb impulse is stereo, decorrelated, the requested length and decays", () => {
  const [l, r] = impulse(2);
  assert.ok(l.length >= 2 * SR && l.length < 2.1 * SR);
  assert.notDeepEqual(l, r);
  const q = Math.floor(l.length / 4);
  assert.ok(rms(l.subarray(0, q)) > 20 * rms(l.subarray(3 * q)));
});

test("stereo delay repeats each side into the other after its delay time", () => {
  const L = new Float32Array(SR), R = new Float32Array(SR);
  L[0] = 1;
  const [dl, dr] = delay([L, R], { left: 0.1, right: 0.2 });
  assert.ok(peak(dl.subarray(0, 0.1 * SR)) === 0 && peak(dr.subarray(0, 0.2 * SR)) === 0);
  assert.ok(peak(dr.subarray(0.2 * SR)) > 0.05);
});

test("master peaks at exactly -1 dBFS, soft-limits and fades to silence at both ends", () => {
  const bus = [new Float32Array(SR), new Float32Array(SR)];
  mixInto(bus, sine(1, 330), 0, 3, -0.5);
  const out = master(bus);
  assert.ok(Math.abs(peak(out) - PEAK) < 1e-6);
  assert.equal(out[0], 0);
  assert.ok(Math.abs(out[out.length - 1]) < 1e-3 && Math.abs(out[out.length - 2]) < 1e-3);
  assert.ok(softLimit(5) < 1 && softLimit(0.3) === 0.3);
});

test("encodeWav writes a 48 kHz stereo 16-bit header", () => {
  const wav = encodeWav(new Float32Array(8));
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.readUInt32LE(24), 48000);
  assert.equal(wav.readUInt16LE(32), 4);
  assert.equal(wav.length, 44 + 16);
});
