import type { FeedbackCue } from '../system-window/feedback.ts';

export type SignatureCue = 'rift.open' | 'proof.seal' | 'rank.up' | 'reality.diff' | 'ledger.reveal';
export type SoundCue = SignatureCue | FeedbackCue;
export type SoundBus = 'signature' | 'ui';
export type Wave = 'sine' | 'triangle' | 'square';

export type SynthTone = { fromHz: number; toHz: number; ms: number; wave: Wave; gain: number };
export type LicenceRecord = { author: string; spdx: string; origin: 'original-synth' | 'recorded' | 'licensed'; source: string };
export type SoundSpec = {
  cue: SoundCue; bus: SoundBus; gain: number; meaningful: boolean;
  caption: string; tones: readonly SynthTone[]; licence: LicenceRecord;
};

export const signatureCues: readonly SignatureCue[] = ['rift.open', 'proof.seal', 'rank.up', 'reality.diff', 'ledger.reveal'];

const licence: LicenceRecord = { author: 'RIFT', spdx: 'CC0-1.0', origin: 'original-synth', source: 'apps/mobile/src/sound/synth.ts' };
const t = (fromHz: number, toHz: number, ms: number, wave: Wave, gain: number): SynthTone => ({ fromHz, toHz, ms, wave, gain });
const s = (cue: SoundCue, bus: SoundBus, gain: number, meaningful: boolean, caption: string, tones: SynthTone[]): SoundSpec =>
  ({ cue, bus, gain, meaningful, caption, tones, licence });

export const soundCatalog: Record<SoundCue, SoundSpec> = {
  'rift.open': s('rift.open', 'signature', 0.8, true, 'Rift opened', [
    t(180, 540, 160, 'triangle', 0.7), t(540, 810, 140, 'sine', 0.5),
  ]),
  'proof.seal': s('proof.seal', 'signature', 0.85, true, 'Proof sealed', [
    t(220, 110, 80, 'square', 0.45), t(440, 660, 140, 'triangle', 0.65),
  ]),
  'rank.up': s('rank.up', 'signature', 0.95, true, 'Rank up', [
    t(330, 330, 110, 'triangle', 0.6), t(440, 440, 110, 'triangle', 0.7), t(660, 880, 240, 'sine', 0.85),
  ]),
  'reality.diff': s('reality.diff', 'signature', 0.75, true, 'Reality Diff revealed', [
    t(320, 480, 120, 'sine', 0.55), t(480, 720, 160, 'triangle', 0.6),
  ]),
  'ledger.reveal': s('ledger.reveal', 'signature', 0.7, true, 'Weekly Ledger ready', [
    t(260, 390, 130, 'triangle', 0.5), t(520, 520, 170, 'sine', 0.55),
  ]),
  'window.enter': s('window.enter', 'ui', 0.45, false, 'System window opened', [t(420, 560, 60, 'sine', 0.35)]),
  'window.dismiss': s('window.dismiss', 'ui', 0.35, false, 'System window closed', [t(420, 280, 55, 'sine', 0.3)]),
};
