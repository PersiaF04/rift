import type { SoundSpec, Wave } from './catalog.ts';

const osc = (wave: Wave, phase: number): number => {
  const t = ((phase % 1) + 1) % 1;
  return wave === 'sine' ? Math.sin(t * Math.PI * 2) : wave === 'triangle' ? 1 - 4 * Math.abs(t - 0.5) : t < 0.5 ? 1 : -1;
};

const ascii = (view: DataView, offset: number, text: string) => {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
};

// Deterministic 16-bit mono PCM WAV for every cue in the original SFX set.
export function renderWav(spec: SoundSpec, sampleRate = 22050): Uint8Array {
  const total = spec.tones.reduce((n, tone) => n + Math.max(1, Math.round((tone.ms / 1000) * sampleRate)), 0);
  const dataBytes = total * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  ascii(view, 0, 'RIFF'); view.setUint32(4, 36 + dataBytes, true); ascii(view, 8, 'WAVE');
  ascii(view, 12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  ascii(view, 36, 'data'); view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (const tone of spec.tones) {
    const count = Math.max(1, Math.round((tone.ms / 1000) * sampleRate));
    const fade = Math.min(Math.round(sampleRate * 0.005), Math.floor(count / 2));
    for (let i = 0, phase = 0; i < count; i++) {
      const hz = tone.fromHz + (tone.toHz - tone.fromHz) * (count > 1 ? i / (count - 1) : 0);
      const env = fade > 0 ? Math.min(1, (i + 1) / fade, (count - i) / fade) : 1;
      const sample = Math.max(-1, Math.min(1, osc(tone.wave, phase) * tone.gain * env));
      view.setInt16(offset, Math.round(sample * 0x7fff), true);
      offset += 2;
      phase += hz / sampleRate;
    }
  }
  return new Uint8Array(buf);
}
