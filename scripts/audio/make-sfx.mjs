#!/usr/bin/env node
// Procedural Manhwa System SFX generator for RIFT (100% original, deterministic).
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { HERO_CUES, renderHero } from './cues-v2.mjs';
import { UI_CUES, renderUi } from './cues-v2-ui.mjs';
import { SR as SR_V2 } from './dsp.mjs';
import { encodeWav as encodeStereoWav } from './space.mjs';

export const SAMPLE_RATE = 44100;
const OUT_DIR = resolve('apps/mobile/assets/sfx'), TARGET_RMS = 0.16, PEAK_CEIL = 0.89;

const rngOf = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return (((x ^ (x >>> 14)) >>> 0) / 4294967296) * 2 - 1;
};
const osc = (wave, ph) => {
  const t = ((ph % 1) + 1) % 1;
  return wave === 'sine' ? Math.sin(t * Math.PI * 2) : wave === 'saw' ? 2 * t - 1 : 1 - 4 * Math.abs(t - 0.5);
};
function adsr(t, dur, [a, d, s, r]) {
  if (t < 0 || t >= dur) return 0;
  const rel = Math.max(a + d, dur - r);
  if (t < a) return a > 0 ? t / a : 1;
  if (t < a + d) return 1 - (1 - s) * ((t - a) / d);
  return t < rel ? s : r > 0 ? s * Math.max(0, 1 - (t - rel) / r) : 0;
}

function addTone(buf, [start, dur, f0, f1, wave, gain, env]) {
  const i0 = Math.round(start * SAMPLE_RATE), len = Math.round(dur * SAMPLE_RATE);
  for (let i = 0, ph = 0; i < len && i0 + i < buf.length; i++) {
    const hz = f0 + (f1 - f0) * (len > 1 ? i / (len - 1) : 0);
    ph += hz / SAMPLE_RATE;
    buf[i0 + i] += osc(wave, ph) * gain * adsr(i / SAMPLE_RATE, dur, env);
  }
}

function addNoise(buf, [start, dur, gain, cutoff, hp, env, seed]) {
  const rng = rngOf(seed), i0 = Math.round(start * SAMPLE_RATE), len = Math.round(dur * SAMPLE_RATE);
  const alpha = Math.min(1, (2 * Math.PI * cutoff) / (SAMPLE_RATE + 2 * Math.PI * cutoff));
  for (let i = 0, lp = 0; i < len && i0 + i < buf.length; i++) {
    const raw = rng();
    lp += alpha * (raw - lp);
    buf[i0 + i] += (hp ? raw - lp : lp) * gain * adsr(i / SAMPLE_RATE, dur, env);
  }
}

function applyReverb(buf, mix = 0.18, decay = 0.36) {
  if (mix <= 0) return buf;
  const taps = [0.017, 0.029, 0.043, 0.061].map((s) => Math.round(s * SAMPLE_RATE));
  const out = new Float32Array(buf);
  for (let i = 0; i < out.length; i++) {
    let wet = 0;
    for (let k = 0; k < taps.length; k++) if (i >= taps[k]) wet += out[i - taps[k]] * Math.pow(decay, k + 1);
    out[i] = buf[i] * (1 - mix) + wet * mix;
  }
  return out;
}

function normalise(buf, targetRms = TARGET_RMS) {
  let sumSq = 0, peak = 0;
  for (let i = 0; i < buf.length; i++) { sumSq += buf[i] * buf[i]; peak = Math.max(peak, Math.abs(buf[i])); }
  if (peak === 0) return buf;
  const scale = Math.min(targetRms / Math.max(Math.sqrt(sumSq / buf.length), 1e-6), PEAK_CEIL / peak);
  return buf.map((v) => Math.max(-1, Math.min(1, v * scale)));
}

export function encodeWav(samples, sampleRate = SAMPLE_RATE) {
  const bytes = samples.length * 2, buf = Buffer.alloc(44 + bytes);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + bytes, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(bytes, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.round(samples[i] * 0x7fff), 44 + i * 2);
  return buf;
}

// Tuple formats: tone [start, dur, f0, f1, wave, gain, [a,d,s,r]]; noise [start, dur, gain, cutoff, hp, [a,d,s,r], seed]
export const CUES = {
  'system-open': { dur: 0.42, reverb: 0.2, tones: [
    [0.02, 0.2, 587.3, 587.3, 'sine', 0.6, [0.004, 0.05, 0.35, 0.1]],
    [0.07, 0.26, 880, 1174.7, 'sine', 0.55, [0.004, 0.06, 0.3, 0.14]],
    [0.07, 0.18, 1760, 1760, 'saw', 0.12, [0.003, 0.04, 0.2, 0.1]],
  ], noises: [[0, 0.16, 0.22, 2600, true, [0.03, 0.04, 0.3, 0.08], 11]] },
  'notice-alert': { dur: 0.34, reverb: 0.15, tones: [
    [0, 0.11, 784, 784, 'sine', 0.65, [0.003, 0.03, 0.4, 0.05]],
    [0.1, 0.18, 1046.5, 1046.5, 'sine', 0.65, [0.003, 0.04, 0.35, 0.1]],
    [0.1, 0.12, 2093, 2093, 'tri', 0.15, [0.002, 0.03, 0.2, 0.07]],
  ], noises: [] },
  'quest-accepted': { dur: 0.4, reverb: 0.18, tones: [
    [0, 0.1, 440, 554.4, 'saw', 0.25, [0.004, 0.03, 0.4, 0.05]],
    [0.06, 0.26, 659.3, 659.3, 'sine', 0.65, [0.004, 0.05, 0.4, 0.14]],
    [0.11, 0.22, 987.8, 987.8, 'tri', 0.4, [0.004, 0.05, 0.3, 0.12]],
  ], noises: [[0, 0.05, 0.18, 3200, true, [0.002, 0.015, 0.2, 0.02], 23]] },
  'proof-accepted': { dur: 0.45, reverb: 0.22, tones: [
    [0, 0.14, 523.3, 523.3, 'sine', 0.55, [0.003, 0.04, 0.4, 0.07]],
    [0.07, 0.18, 659.3, 659.3, 'sine', 0.55, [0.003, 0.04, 0.4, 0.09]],
    [0.14, 0.26, 1046.5, 1046.5, 'sine', 0.65, [0.004, 0.06, 0.35, 0.14]],
    [0.14, 0.2, 1568, 1568, 'tri', 0.2, [0.004, 0.05, 0.25, 0.1]],
  ], noises: [] },
  'proof-rejected': { dur: 0.32, reverb: 0.08, tones: [
    [0, 0.14, 185, 155, 'saw', 0.38, [0.005, 0.04, 0.5, 0.06]],
    [0.09, 0.18, 146.8, 123.5, 'saw', 0.35, [0.005, 0.05, 0.45, 0.09]],
    [0, 0.24, 92.5, 92.5, 'sine', 0.45, [0.005, 0.06, 0.4, 0.1]],
  ], noises: [[0, 0.18, 0.16, 420, false, [0.005, 0.04, 0.35, 0.08], 31]] },
  'rift-open': { dur: 0.72, reverb: 0.28, tones: [
    [0, 0.52, 73.4, 220, 'saw', 0.32, [0.14, 0.12, 0.55, 0.2]],
    [0, 0.56, 110, 330, 'sine', 0.55, [0.12, 0.12, 0.5, 0.24]],
    [0.22, 0.42, 880, 1318.5, 'sine', 0.35, [0.04, 0.08, 0.3, 0.24]],
    [0.26, 0.38, 1760, 2093, 'tri', 0.18, [0.03, 0.08, 0.25, 0.22]],
  ], noises: [[0.04, 0.46, 0.24, 1900, true, [0.16, 0.08, 0.35, 0.18], 47]] },
  'rank-up': { dur: 0.85, reverb: 0.3, tones: [
    [0, 0.16, 293.7, 293.7, 'tri', 0.5, [0.004, 0.04, 0.45, 0.08]],
    [0.09, 0.16, 440, 440, 'tri', 0.55, [0.004, 0.04, 0.45, 0.08]],
    [0.18, 0.18, 587.3, 587.3, 'saw', 0.28, [0.004, 0.04, 0.45, 0.09]],
    [0.27, 0.5, 880, 880, 'sine', 0.7, [0.005, 0.09, 0.45, 0.28]],
    [0.27, 0.46, 1174.7, 1174.7, 'tri', 0.42, [0.005, 0.08, 0.35, 0.26]],
    [0.27, 0.34, 146.8, 55, 'sine', 0.75, [0.004, 0.09, 0.3, 0.2]],
  ], noises: [[0.26, 0.14, 0.26, 1400, false, [0.003, 0.04, 0.25, 0.08], 59]] },
  'stat-up': { dur: 0.34, reverb: 0.16, tones: [
    [0, 0.035, 1100, 880, 'tri', 0.45, [0.001, 0.01, 0.2, 0.015]],
    [0.055, 0.035, 1320, 1046.5, 'tri', 0.5, [0.001, 0.01, 0.2, 0.015]],
    [0.11, 0.2, 1568, 1568, 'sine', 0.6, [0.003, 0.05, 0.35, 0.11]],
  ], noises: [] },
  'button-tap': { dur: 0.055, reverb: 0, rms: 0.11, tones: [
    [0, 0.035, 1400, 520, 'sine', 0.6, [0.001, 0.012, 0.15, 0.018]],
  ], noises: [[0, 0.02, 0.3, 3600, true, [0.001, 0.006, 0.15, 0.01], 73]] },
};

// SFX v2 (#470): every cue renders 48 kHz interleaved stereo (hero cues stage 1, UI cues stage 2).
export const isV2 = (name) => name in HERO_CUES || name in UI_CUES;

export function synthesiseCue(name) {
  if (name in HERO_CUES) return renderHero(name);
  if (name in UI_CUES) return renderUi(name);
  const spec = CUES[name];
  const buf = new Float32Array(Math.round(spec.dur * SAMPLE_RATE));
  for (const t of spec.tones) addTone(buf, t);
  for (const n of spec.noises) addNoise(buf, n);
  return normalise(applyReverb(buf, spec.reverb, 0.36), spec.rms ?? TARGET_RMS);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(OUT_DIR, { recursive: true });
  let m4a = 0;
  for (const name of Object.keys(CUES)) {
    const wav = join(OUT_DIR, `${name}.wav`);
    writeFileSync(wav, isV2(name) ? encodeStereoWav(synthesiseCue(name), SR_V2, 2) : encodeWav(synthesiseCue(name)));
    const kbps = isV2(name) ? '160k' : '96k';
    const enc = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'aac', '-b:a', kbps, join(OUT_DIR, `${name}.m4a`)]);
    if (enc.status === 0) m4a++;
  }
  console.log(`Generated ${Object.keys(CUES).length} WAV${m4a ? ` + ${m4a} M4A` : ' (WAV only)'} cues in ${OUT_DIR}`);
}
