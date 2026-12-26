// SFX v2 UI cues (stage 2 of #470): the six everyday cues, in the same layered style and DSP as the hero cues.
import { glide, adEnv, riseEnv, sine, sawStack, fm, noise, biquad, shape, mixInto } from './dsp.mjs';
import { stereoShape, stereoFilter, wideNoise, ring, bell, subDrop, space, renderSpatial } from './cues-v2.mjs';

// Bright high-passed noise click: the cold digital edge on a strike.
const tick = (seed, hz = 5000, tau = 0.004) => shape(biquad(noise(ring(tau) + 0.002, seed), 'hp', hz), adEnv(0.0005, tau));
// Soft sine bloom of a chord, swelling in then decaying.
const bloom = (bus, at, hzs, tau, gain, attack = 0.04) =>
  hzs.forEach((hz, k) => mixInto(bus, shape(sine(ring(tau), hz), adEnv(attack, tau)), at, gain, k % 2 ? 0.35 : -0.35));

function noticeAlert(bus) {
  [[880, -0.35, 0], [1318.5, 0.35, 0.13]].forEach(([hz, pan, at], k) => {
    mixInto(bus, bell(hz, 3.5, 0.22, 2.8), at, 0.42, pan);
    mixInto(bus, bell(hz * 2, 1.41, 0.12, 1.6), at, 0.14, -pan);
    mixInto(bus, tick(51 + k, 6500), at, 0.22, pan);
  });
}

function questAccepted(bus) {
  const S = 0.42, rise = riseEnv(S, 2, 0.01);
  for (const hz of [293.7, 370, 440]) {
    const chord = sawStack(S + 0.01, (t) => glide(hz * 0.94, hz, t / S), { voices: 5, cents: 14, seed: Math.round(hz) });
    mixInto(bus, stereoShape(stereoFilter(chord, 'lp', (t) => glide(400, 4200, t / S), 1.2), rise), 0, 0.22);
  }
  mixInto(bus, stereoShape(wideNoise(S + 0.01, 61, 'hp', (t) => glide(1500, 8000, t / S), 0.8), rise), 0, 0.3);
  mixInto(bus, subDrop(90, 48, 0.12, 0.2), S, 0.7);
  mixInto(bus, tick(62, 4500, 0.006), S, 0.3);
  bloom(bus, S, [293.7, 440, 587.3], 0.3, 0.1, 0.01);
  [1760, 2217.5, 2637, 3520].forEach((hz, k) => mixInto(bus, bell(hz, 3.5, 0.2, 2), S + k * 0.045, 0.2, k % 2 ? 0.55 : -0.55));
}

function proofAccepted(bus) {
  mixInto(bus, subDrop(150, 55, 0.09, 0.12), 0, 0.9);
  mixInto(bus, shape(biquad(noise(ring(0.05), 71), 'lp', 900), adEnv(0.002, 0.05)), 0, 0.35);
  [587.3, 740, 880].forEach((hz, k) => mixInto(bus, bell(hz, 1.41, 0.3, 2.2), 0.04 + k * 0.03, 0.28, (k - 1) * 0.5));
  bloom(bus, 0.05, [293.7, 370, 440, 587.3], 0.32, 0.09);
  [2349.3, 2960, 3520].forEach((hz, k) => mixInto(bus, bell(hz, 3.5, 0.16, 1.6), 0.14 + k * 0.05, 0.15, k % 2 ? 0.6 : -0.6));
  mixInto(bus, stereoShape(wideNoise(ring(0.08), 72, 'hp', 7000, 0.7), adEnv(0.01, 0.08)), 0.14, 0.12);
}

// Detuned low synth bending down a semitone-wide cluster, lowpass closing: dark, not a buzzer.
function proofRejected(bus) {
  const B = 0.32;
  for (const [hz, seed] of [[110, 81], [116.5, 82]]) {
    const low = sawStack(ring(0.11) + B, (t) => glide(hz, hz * 0.75, t / B), { voices: 5, cents: 20, seed });
    mixInto(bus, stereoShape(stereoFilter(low, 'lp', (t) => glide(1400, 260, t / B), 1.4), adEnv(0.006, 0.16)), 0, 0.4);
  }
  mixInto(bus, subDrop(85, 42, 0.1, 0.18), 0, 0.85);
  mixInto(bus, shape(biquad(noise(ring(0.06), 83), 'lp', 380), adEnv(0.003, 0.06)), 0, 0.6);
}

function statUp(bus) {
  [1318.5, 1760, 2217.5].forEach((hz, k) => {
    mixInto(bus, bell(hz, 3.5, 0.05, 1.8), k * 0.06, 0.32, -0.5 + k * 0.5);
    mixInto(bus, tick(91 + k, 7000, 0.002), k * 0.06, 0.1, -0.5 + k * 0.5);
  });
  bloom(bus, 0.18, [587.3, 880, 1174.7], 0.2, 0.12, 0.05);
  mixInto(bus, bell(2960, 1.41, 0.22, 1), 0.2, 0.1, 0.3);
}

// Glassy UI tick: short FM strike plus a soft sine body; no long tail so repeats stay clean.
function buttonTap(bus) {
  mixInto(bus, shape(fm(0.06, 2637, 3.5, (t) => 1.4 * Math.exp(-t / 0.006)), adEnv(0.001, 0.012)), 0, 0.4);
  mixInto(bus, shape(sine(0.06, (t) => glide(1500, 1100, t / 0.03)), adEnv(0.001, 0.01)), 0, 0.5);
  mixInto(bus, tick(101, 6000, 0.0015), 0, 0.25);
}

export const UI_CUES = {
  'notice-alert': { dur: 0.85, build: noticeAlert, space: () => space(1.6, 0.32, 0.12, 53) },
  'quest-accepted': { dur: 1.1, build: questAccepted, space: () => space(1.8, 0.32, 0.12, 59) },
  'proof-accepted': { dur: 0.95, build: proofAccepted, space: () => space(1.6, 0.3, 0.1, 67) },
  'proof-rejected': { dur: 0.62, build: proofRejected, space: () => space(1.2, 0.18, 0.05, 79), fadeOut: 0.15 },
  'stat-up': { dur: 0.75, build: statUp, space: () => space(1.5, 0.28, 0.1, 89), fadeOut: 0.2 },
  'button-tap': { dur: 0.085, build: buttonTap, space: () => space(0.3, 0.08, 0, 97), fadeOut: 0.03 },
};
export const renderUi = (name) => renderSpatial(UI_CUES[name]);
