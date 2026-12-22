import { sound } from '../theme/tokens.ts';
import { soundCatalog, type SoundBus, type SoundCue } from './catalog.ts';

export type AudioOutput = { play(cue: SoundCue, gain: number): void };
export type SystemMute = { isMuted(): boolean };
export type SoundCaption = { cue: SoundCue; text: string };
export type CaptionSink = (caption: SoundCaption) => void;
export type MixLevels = { master: number } & Record<SoundBus, number>;
export type PlayResult = { cue: SoundCue; played: boolean; gain: number; caption: string | null; muted: boolean };
export type MixerOptions = {
  output?: AudioOutput; system?: SystemMute; onCaption?: CaptionSink;
  levels?: Partial<MixLevels>; muted?: boolean;
};

// Quiet by default, loud on purpose: UI cues sit below signature moments.
export const defaultMixLevels: MixLevels = { ...sound.mix };

const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);
const merge = (base: MixLevels, patch?: Partial<MixLevels>): MixLevels => ({
  master: clamp(patch?.master ?? base.master),
  signature: clamp(patch?.signature ?? base.signature),
  ui: clamp(patch?.ui ?? base.ui),
});

export function createMixer(options: MixerOptions = {}) {
  const output: AudioOutput = options.output ?? { play() {} };
  const system: SystemMute = options.system ?? { isMuted: () => false };
  let playerMuted = options.muted ?? false;
  let mix = merge(defaultMixLevels, options.levels);

  return {
    play(cue: SoundCue): PlayResult {
      const spec = soundCatalog[cue];
      const caption = spec.meaningful ? spec.caption : null;
      if (caption) options.onCaption?.({ cue, text: caption });
      const muted = system.isMuted() || playerMuted;
      const gain = muted ? 0 : clamp(mix.master * mix[spec.bus] * spec.gain);
      const played = !muted && gain > 0;
      if (played) output.play(cue, gain);
      return { cue, played, gain, caption, muted };
    },
    setLevels: (patch: Partial<MixLevels>): MixLevels => ({ ...(mix = merge(mix, patch)) }),
    levels: (): MixLevels => ({ ...mix }),
    setMuted(muted: boolean): void { playerMuted = muted; },
    isMuted: (): boolean => system.isMuted() || playerMuted,
  };
}

export type SoundMixer = ReturnType<typeof createMixer>;
