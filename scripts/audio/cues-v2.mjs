// SFX v2 hero cues: original cinematic "System" designs built from layered synthesis (stage 1 of #470).
import { len, glide, adEnv, riseEnv, sine, sawStack, fm, noise, biquad, shape, drive, mixInto } from './dsp.mjs';
import { impulse, reverb, delay, master } from './space.mjs';

export const stereoShape = ([L, R], env, gain = 1) => [shape(L, env, gain), shape(R, env, gain)];
export const stereoFilter = ([L, R], type, hz, q) => [biquad(L, type, hz, q), biquad(R, type, hz, q)];
// Wide filtered-noise layer: independent seeds per side.
export const wideNoise = (dur, seed, type, hz, q) => [biquad(noise(dur, seed), type, hz, q), biquad(noise(dur, seed + 1), type, hz, q)];
// FM bell/glass: the modulation index decays faster than the amplitude, so the strike is bright and the tail pure.
// Every decaying layer runs 7 time constants (-60 dB) so nothing is cut off mid-tail (no clicks).
export const ring = (tau) => 7 * tau;
export const bell = (hz, ratio = 3.5, tau = 0.35, index = 2.4) =>
  shape(fm(ring(tau), hz, ratio, (t) => index * Math.exp(-t / (tau * 0.4))), adEnv(0.002, tau));
// Sub drop: a sine sweeping down over `sweep` seconds.
export const subDrop = (from, to, tau, sweep) => shape(sine(ring(tau), (t) => glide(from, to, t / sweep)), adEnv(0.004, tau));

function systemOpen(bus) {
  mixInto(bus, stereoShape(wideNoise(0.56, 11, 'bp', (t) => glide(1800, 9500, t / 0.56), 1.4), riseEnv(0.55, 2.2)), 0, 0.5);
  [[880, -0.5], [1318.5, 0.45], [1975.5, -0.25], [2217.5, 0.6]].forEach(([hz, pan], k) =>
    mixInto(bus, bell(hz, 3.5, 0.32), 0.1 + k * 0.11, 0.32, pan));
  mixInto(bus, subDrop(95, 42, 0.16, 0.3), 0.55, 0.9);
  mixInto(bus, shape(biquad(noise(0.02, 12), 'hp', 3500), adEnv(0.0005, 0.004)), 0.55, 0.35);
  for (const hz of [220, 329.6, 440, 659.3]) mixInto(bus, shape(sine(ring(0.3), hz), adEnv(0.01, 0.3)), 0.55, 0.12, hz > 400 ? 0.3 : -0.3);
  mixInto(bus, bell(3520, 1.41, 0.4, 1.2), 0.56, 0.16, 0.2);
}

function riftOpen(bus) {
  const R = 1.5, rise = riseEnv(R, 3, 0.008);
  mixInto(bus, stereoShape(wideNoise(R + 0.01, 21, 'hp', (t) => glide(900, 7000, t / R), 0.7), rise), 0, 0.55);
  mixInto(bus, stereoShape(wideNoise(R + 0.01, 23, 'bp', (t) => glide(300, 2400, t / R), 6), rise), 0, 0.8);
  const stack = sawStack(R + 0.01, (t) => glide(73.4, 146.8, t / R), { voices: 7, cents: 22, seed: 5 });
  mixInto(bus, stereoShape(stereoFilter(stack, 'lp', (t) => glide(250, 4500, t / R), 1.2), rise), 0, 0.55);
  mixInto(bus, subDrop(120, 30, 0.6, 0.85), R, 1.2);
  const thud = noise(ring(0.14), 24), hit = drive(biquad(sawStack(ring(0.14), 55, { voices: 3, seed: 6 })[0].map((v, i) => v + thud[i]), 'lp', 600), 4);
  mixInto(bus, shape(hit, adEnv(0.002, 0.14)), R, 0.75);
  mixInto(bus, stereoShape(wideNoise(ring(0.3), 25, 'bp', (t) => glide(6000, 250, t / 1.1), 1.1), adEnv(0.04, 0.3)), R, 0.7);
  const pad = sawStack(ring(0.55), 73.4, { voices: 5, cents: 12, seed: 7 });
  mixInto(bus, stereoShape(stereoFilter(pad, 'lp', 700, 0.8), adEnv(0.08, 0.55)), R + 0.02, 0.35);
}

function rankUp(bus) {
  const B = 1.2, rise = riseEnv(B, 2.5, 0.01);
  mixInto(bus, stereoShape(wideNoise(B + 0.02, 31, 'hp', (t) => glide(1200, 9000, t / B), 0.8), rise), 0, 0.4);
  const climb = sawStack(B + 0.02, (t) => glide(146.8, 293.7, t / B), { voices: 7, cents: 18, seed: 8 });
  mixInto(bus, stereoShape(stereoFilter(climb, 'lp', (t) => glide(300, 3500, t / B), 1.5), rise), 0, 0.45);
  mixInto(bus, shape(sine(B + 0.02, (t) => glide(36.7, 73.4, t / B)), rise), 0, 0.5);
  mixInto(bus, subDrop(110, 36, 0.45, 0.7), B, 1.1);
  for (const hz of [146.8, 220, 293.7, 370]) {
    const stab = sawStack(ring(0.28), hz, { voices: 5, cents: 9, seed: Math.round(hz) });
    mixInto(bus, stereoShape(stereoFilter(stab, 'lp', (t) => 700 + 3200 * Math.exp(-t / 0.12), 1.1), adEnv(0.025, 0.28)), B, 0.3);
  }
  mixInto(bus, stereoShape(wideNoise(ring(0.45), 33, 'hp', 5200, 0.7), adEnv(0.003, 0.45)), B, 0.45);
  mixInto(bus, bell(520, 1.41, 0.6, 3.2), B, 0.12, -0.3);
  for (const hz of [293.7, 370, 440, 587.3, 659.3]) mixInto(bus, shape(sine(ring(0.7), hz), adEnv(0.18, 0.7)), B + 0.2, 0.14, hz > 440 ? 0.4 : -0.4);
  [1174.7, 1480, 1760, 2349.3, 2960].forEach((hz, k) => mixInto(bus, bell(hz, 3.5, 0.4, 1.8), B + 0.28 + k * 0.08, 0.2, k % 2 ? 0.6 : -0.6));
}

export const space = (seconds, wet, echo, seed) => ({ ir: impulse(seconds, { seed }), wet, echo });
export const HERO_CUES = {
  'system-open': { dur: 1.6, build: systemOpen, space: () => space(1.8, 0.35, 0.12, 41) },
  'rift-open': { dur: 3.4, build: riftOpen, space: () => space(2.4, 0.4, 0.1, 43) },
  'rank-up': { dur: 3.4, build: rankUp, space: () => space(2.2, 0.36, 0.14, 47) },
};

// Dry bus → convolution reverb + stereo delay → master. Returns interleaved stereo at 48 kHz.
export function renderSpatial(cue) {
  const bus = [new Float32Array(len(cue.dur)), new Float32Array(len(cue.dur))];
  cue.build(bus);
  const { ir, wet, echo } = cue.space(), [rl, rr] = reverb(bus, ir), [dl, dr] = delay(bus);
  const out = bus.map((ch, c) => ch.map((v, i) => v + wet * (c ? rr : rl)[i] + echo * (c ? dr : dl)[i]));
  return master(out, { rms: 0.12, fadeOut: cue.fadeOut ?? 0.25 });
}
export const renderHero = (name) => renderSpatial(HERO_CUES[name]);
