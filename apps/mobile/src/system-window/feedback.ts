import type { WindowPhase } from './motion.ts';

// Sound and haptics hook points for system windows. Both ports are stubbed: the original
// SFX set and haptic patterns arrive with the signature moments (#14) and plug in here
// (e.g. expo-audio and expo-haptics adapters) without touching the window component.
// Sound must respect the system mute and the player's sound setting (E15.R4); any sound
// with meaning also has on-screen text (E16.R2), which the window body already provides.

export type FeedbackCue = 'window.enter' | 'window.dismiss';

export type SoundPort = { play(cue: FeedbackCue): void };
export type HapticsPort = { impact(cue: FeedbackCue): void };

export const silentSound: SoundPort = { play() {} };
export const noHaptics: HapticsPort = { impact() {} };

const cues: Record<WindowPhase, FeedbackCue | null> = {
  enter: 'window.enter',
  idle: null,
  dismiss: 'window.dismiss',
};

export type FeedbackOptions = { sound?: SoundPort; haptics?: HapticsPort; muted?: boolean };

export function createFeedback({ sound = silentSound, haptics = noHaptics, muted = false }: FeedbackOptions = {}) {
  return {
    onPhase(phase: WindowPhase): void {
      const cue = cues[phase];
      if (!cue) return;
      if (!muted) sound.play(cue);
      haptics.impact(cue);
    },
  };
}

export type Feedback = ReturnType<typeof createFeedback>;
