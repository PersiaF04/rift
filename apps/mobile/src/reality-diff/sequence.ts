import { motion } from '../theme/tokens.ts';

// Frame-by-frame specification for the Reality Diff signature moment (E15.R3).
// Sound and haptics sit behind injected ports (E15.R4); every cue pairs with on-screen caption text (E16.R2).
export type DiffPhase = 'before' | 'wipe' | 'seal' | 'settled';
export type DiffEvent = 'play' | 'advance' | 'skip';
export type DiffCue = 'diff.before' | 'diff.wipe' | 'diff.seal';
export type HapticStyle = 'light' | 'medium' | 'heavy';
export type DiffPose = { reveal: number; afterOpacity: number; scale: number; stampOpacity: number };
export type DiffMotionSpec = {
  from: DiffPose; to: DiffPose; duration: number; easing: readonly number[];
  cue: DiffCue | null; haptic: HapticStyle | null; caption: string;
};

const order: readonly DiffPhase[] = ['before', 'wipe', 'seal', 'settled'];
const pose = (reveal: number, afterOpacity: number, scale: number, stampOpacity: number): DiffPose => ({ reveal, afterOpacity, scale, stampOpacity });
export function nextDiffPhase(phase: DiffPhase, event: DiffEvent): DiffPhase {
  if (event === 'play') return 'before';
  if (event === 'skip') return 'settled';
  return order[Math.min(order.indexOf(phase) + 1, order.length - 1)];
}
const settled: DiffMotionSpec = {
  from: pose(1, 1, 1, 1), to: pose(1, 1, 1, 1), duration: motion.duration.instant,
  easing: motion.easing.enter, cue: null, haptic: null, caption: 'After — Rift cleared',
};
const full: Record<DiffPhase, DiffMotionSpec> = {
  before: { from: pose(0, 1, 1, 0), to: pose(0, 1, 1, 0), duration: motion.duration.slow, easing: motion.easing.enter, cue: 'diff.before', haptic: 'light', caption: 'Before' },
  wipe: { from: pose(0, 1, 1, 0), to: pose(1, 1, 1, 0), duration: motion.duration.slow * 2, easing: motion.easing.enter, cue: 'diff.wipe', haptic: 'medium', caption: 'Comparing before and after' },
  seal: { from: pose(1, 1, 1.04, 0), to: pose(1, 1, 1, 1), duration: motion.duration.base, easing: motion.easing.exit, cue: 'diff.seal', haptic: 'heavy', caption: 'After — Rift cleared' },
  settled,
};
// Reduced motion: no wipe travel and no scale punch; cross-fades cleanly between before and after.
const reduced: Record<DiffPhase, DiffMotionSpec> = {
  before: { ...full.before, from: pose(0, 0, 1, 0), to: pose(0, 0, 1, 0), duration: motion.duration.fast },
  wipe: { ...full.wipe, from: pose(1, 0, 1, 0), to: pose(1, 1, 1, 0), duration: motion.duration.fast },
  seal: { ...full.seal, from: pose(1, 1, 1, 0), to: pose(1, 1, 1, 1), duration: motion.duration.fast },
  settled,
};
export const diffMotion = (phase: DiffPhase, reducedMotion: boolean): DiffMotionSpec => (reducedMotion ? reduced : full)[phase];

export type SoundPort = { play(cue: DiffCue): void };
export type HapticsPort = { impact(cue: DiffCue, style: HapticStyle): void };
export const silentSound: SoundPort = { play() {} };
export const noHaptics: HapticsPort = { impact() {} };

export function createDiffFeedback({ sound = silentSound, haptics = noHaptics, muted = false }: { sound?: SoundPort; haptics?: HapticsPort; muted?: boolean } = {}) {
  return {
    onPhase(phase: DiffPhase): void {
      const { cue, haptic } = full[phase];
      if (!cue || !haptic) return;
      if (!muted) sound.play(cue);
      haptics.impact(cue, haptic);
    },
  };
}

export type DiffFeedback = ReturnType<typeof createDiffFeedback>;
