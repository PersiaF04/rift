import type { Stat } from '../api/types.ts';
import type { HapticPattern, Keyframe, SoundCue } from './specs.ts';

export type StatRollup = { stat: Stat; from: number; to: number; current: number };

const stats: readonly Stat[] = ['discipline', 'focus', 'order', 'knowledge', 'vitality'];

// Interpolates stats during the rank-up roll-up; reduced motion snaps straight to final values.
export function rollupStats(
  before: Partial<Record<Stat, number>>,
  after: Partial<Record<Stat, number>>,
  progress: number,
  reducedMotion: boolean,
): StatRollup[] {
  const t = reducedMotion ? 1 : Math.min(1, Math.max(0, progress));
  return stats.filter((s) => after[s] !== undefined).map((stat) => {
    const from = before[stat] ?? 0;
    const to = after[stat]!;
    return { stat, from, to, current: Math.round(from + (to - from) * t) };
  });
}

export type MomentSoundPort = { play(cue: SoundCue): void };
export type MomentHapticsPort = { trigger(pattern: HapticPattern): void };
export const silentMomentSound: MomentSoundPort = { play() {} };
export const noMomentHaptics: MomentHapticsPort = { trigger() {} };

export type MomentFeedbackOptions = { sound?: MomentSoundPort; haptics?: MomentHapticsPort; muted?: boolean; systemMuted?: boolean };

// Dispatches sound/haptic cues per frame while respecting mute settings (E15.R4) and returning captions (E16.R2).
export function createMomentFeedback({ sound = silentMomentSound, haptics = noMomentHaptics, muted = false, systemMuted = false }: MomentFeedbackOptions = {}) {
  return {
    onFrame(frame: Keyframe): string {
      if (frame.sound && !muted && !systemMuted) sound.play(frame.sound);
      if (frame.haptic) haptics.trigger(frame.haptic);
      return frame.caption;
    },
  };
}

export type MomentFeedback = ReturnType<typeof createMomentFeedback>;
