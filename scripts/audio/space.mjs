// Space and mastering for RIFT SFX v2: convolution reverb, stereo delay, soft limiter, fades, stereo WAV.
import { SR, PEAK, len, noise, biquad } from './dsp.mjs';

function bitReverse(re, im) {
  for (let i = 1, j = 0, n = re.length; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
}

// In-place iterative radix-2 FFT (re, im of equal power-of-two length). inverse=true scales by 1/n.
export function fft(re, im, inverse = false) {
  const n = re.length;
  bitReverse(re, im);
  for (let size = 2; size <= n; size <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / size, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let s = 0; s < n; s += size) {
      let cr = 1, ci = 0;
      for (let k = 0; k < size / 2; k++) {
        const a = s + k, b = a + size / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

// Linear convolution via FFT; result length = x.length + h.length - 1.
export function convolve(x, h) {
  const out = x.length + h.length - 1;
  let n = 1; while (n < out) n <<= 1;
  const xr = new Float64Array(n), xi = new Float64Array(n), hr = new Float64Array(n), hi = new Float64Array(n);
  xr.set(x); hr.set(h);
  fft(xr, xi); fft(hr, hi);
  for (let i = 0; i < n; i++) { const r = xr[i] * hr[i] - xi[i] * hi[i]; xi[i] = xr[i] * hi[i] + xi[i] * hr[i]; xr[i] = r; }
  fft(xr, xi, true);
  return Float32Array.from(xr.subarray(0, out));
}

// Stereo impulse: decorrelated noise per side, -60 dB at `seconds`, darkening as it decays, short pre-delay.
export function impulse(seconds = 2, { seed = 7, predelay = 0.012, bright = 9000, dark = 1800 } = {}) {
  return [seed, seed + 101].map((s) => {
    const cut = (t) => dark + (bright - dark) * Math.exp(-t / (seconds / 4));
    const ir = biquad(noise(seconds, s), 'lp', cut, 0.6), out = new Float32Array(len(predelay) + ir.length);
    for (let i = 0; i < ir.length; i++) out[len(predelay) + i] = ir[i] * Math.exp((-6.9 * i) / ir.length);
    const energy = Math.sqrt(out.reduce((a, v) => a + v * v, 0));
    return out.map((v) => v / energy);
  });
}

// Wet-only reverb of a stereo bus, trimmed to the bus length.
export function reverb([L, R], ir) {
  return [convolve(L, ir[0]).subarray(0, L.length), convolve(R, ir[1]).subarray(0, R.length)];
}

// Ping-pong style stereo delay: each side feeds the other, lowpassed on every repeat.
export function delay([L, R], { left = 0.17, right = 0.23, feedback = 0.35, tone = 3500 } = {}) {
  const outL = new Float32Array(L.length), outR = new Float32Array(R.length), dl = len(left), dr = len(right);
  const a = 1 - Math.exp((-2 * Math.PI * tone) / SR);
  let lpL = 0, lpR = 0;
  for (let i = 0; i < L.length; i++) {
    const fl = i >= dl ? R[i - dl] + outR[i - dl] * feedback : 0, fr = i >= dr ? L[i - dr] + outL[i - dr] * feedback : 0;
    lpL += a * (fl - lpL); lpR += a * (fr - lpR); outL[i] = lpL; outR[i] = lpR;
  }
  return [outL, outR];
}

// Soft knee limiter: linear below `knee`, tanh-compressed above, so peaks round off instead of clipping.
export const softLimit = (v, knee = 0.6) => {
  const a = Math.abs(v);
  return a <= knee ? v : Math.sign(v) * (knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee)));
};

// Master: RMS-match into the limiter, fade in/out, then set the final peak to exactly -1 dBFS. Returns interleaved L/R.
export function master([L, R], { rms = 0.2, fadeIn = 0.003, fadeOut = 0.08 } = {}) {
  const n = L.length, power = L.reduce((a, v, i) => a + v * v + R[i] * R[i], 0) / (2 * n);
  const pre = rms / Math.max(Math.sqrt(power), 1e-9), fi = len(fadeIn), fo = len(fadeOut), out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, i / fi, (n - 1 - i) / fo), g = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, fade));
    out[2 * i] = softLimit(L[i] * pre) * g; out[2 * i + 1] = softLimit(R[i] * pre) * g;
  }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return peak > 0 ? out.map((v) => (v * PEAK) / peak) : out;
}

export function encodeWav(samples, sampleRate = SR, channels = 2) {
  const bytes = samples.length * 2, buf = Buffer.alloc(44 + bytes);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + bytes, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * channels * 2, 28);
  buf.writeUInt16LE(channels * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(bytes, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 0x7fff), 44 + i * 2);
  return buf;
}
