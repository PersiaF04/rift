// DSP helpers for RIFT SFX v2: 48 kHz stereo, layered synthesis, space and mastering. Deterministic.
export const SR = 48000;
export const len = (s) => Math.round(s * SR);
export const dbToGain = (db) => Math.pow(10, db / 20);
export const PEAK = dbToGain(-1);

export const rngOf = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return (((x ^ (x >>> 14)) >>> 0) / 4294967296) * 2 - 1;
};
// Exponential glide a→b over x∈[0,1]; musical for pitch and filter sweeps.
export const glide = (a, b, x) => a * Math.pow(b / a, Math.min(1, Math.max(0, x)));
const fnOf = (v) => (typeof v === 'function' ? v : () => v);

// Attack then exponential decay (tau = seconds to fall to 1/e). Optional attack curve power.
export const adEnv = (a, tau, pow = 1) => (t) => (t < a ? Math.pow(t / a, pow) : Math.exp(-(t - a) / tau));
// Swell that rises with power `pow` and cuts with a short release at `dur`.
export const riseEnv = (dur, pow = 2, rel = 0.012) => (t) =>
  t < dur ? Math.pow(t / dur, pow) : Math.max(0, 1 - (t - dur) / rel);

function render(dur, fn) {
  const out = new Float32Array(len(dur));
  for (let i = 0; i < out.length; i++) out[i] = fn(i / SR, i);
  return out;
}

export function sine(dur, hz, phase = 0) {
  const f = fnOf(hz);
  let ph = phase;
  return render(dur, (t) => { ph += f(t) / SR; return Math.sin(2 * Math.PI * ph); });
}

// Band-limited saw (polyBLEP): bright but smooth, no aliasing fizz.
export function saw(dur, hz, phase = 0) {
  const f = fnOf(hz);
  let ph = phase % 1;
  return render(dur, (t) => {
    const dt = f(t) / SR;
    ph += dt; if (ph >= 1) ph -= 1;
    let y = 2 * ph - 1;
    if (ph < dt) { const x = ph / dt; y -= x + x - x * x - 1; } else if (ph > 1 - dt) { const x = (ph - 1) / dt; y -= x * x + x + x + 1; }
    return y;
  });
}

// Detuned saw stack spread across the stereo field. Returns [L, R].
export function sawStack(dur, hz, { voices = 7, cents = 16, width = 0.9, seed = 1 } = {}) {
  const f = fnOf(hz), rng = rngOf(seed), L = new Float32Array(len(dur)), R = new Float32Array(len(dur));
  for (let v = 0; v < voices; v++) {
    const pos = voices > 1 ? (v / (voices - 1)) * 2 - 1 : 0;
    const ratio = Math.pow(2, (pos * cents) / 1200);
    mixInto([L, R], saw(dur, (t) => f(t) * ratio, (rng() + 1) / 2), 0, 1 / Math.sqrt(voices), pos * width);
  }
  return [L, R];
}

// Two-operator FM. ratio 3.5/1.41 → glassy/metallic; index(t) shapes the brightness over time.
export function fm(dur, hz, ratio, index) {
  const f = fnOf(hz), idx = fnOf(index);
  let pc = 0, pm = 0;
  return render(dur, (t) => {
    const c = f(t); pc += c / SR; pm += (c * ratio) / SR;
    return Math.sin(2 * Math.PI * pc + idx(t) * Math.sin(2 * Math.PI * pm));
  });
}

export const noise = (dur, seed) => { const r = rngOf(seed); return render(dur, () => r()); };

// RBJ biquad, coefficients refreshed every 16 samples so cutoff can sweep (hz may be a function of t).
export function biquad(x, type, hz, q = 0.707) {
  const f = fnOf(hz), out = new Float32Array(x.length);
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    if (i % 16 === 0) {
      const w = (2 * Math.PI * Math.min(f(i / SR), SR * 0.45)) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
      const k = type === 'lp' ? (1 - c) / 2 : type === 'hp' ? (1 + c) / 2 : al;
      b0 = k / a0; b1 = (type === 'lp' ? 1 - c : type === 'hp' ? -(1 + c) : 0) / a0;
      b2 = (type === 'bp' ? -al : k) / a0; a1 = (-2 * c) / a0; a2 = (1 - al) / a0;
    }
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y; out[i] = y;
  }
  return out;
}

export const shape = (x, env, gain = 1) => x.map((v, i) => v * fnOf(env)(i / SR) * gain);
export const drive = (x, amount) => x.map((v) => Math.tanh(v * amount) / Math.tanh(amount));

// Equal-power pan of a mono layer (pan -1..1) or a stereo [L, R] pair into a stereo bus at `at` seconds.
export function mixInto(bus, layer, at, gain = 1, pan = 0) {
  const [L, R] = bus, i0 = len(at), stereo = Array.isArray(layer);
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4), gr = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  const n = stereo ? layer[0].length : layer.length;
  for (let i = 0; i < n && i0 + i < L.length; i++) {
    L[i0 + i] += (stereo ? layer[0][i] * gain : layer[i] * gl * Math.SQRT2);
    R[i0 + i] += (stereo ? layer[1][i] * gain : layer[i] * gr * Math.SQRT2);
  }
}
