import type { Verdict } from '../api/types.ts';
import { motion } from '../theme/tokens.ts';

export type SealPose = { opacity: number; scale: number; translateY: number };
export type SealSpec = { label: string; from: SealPose; to: SealPose; duration: number; easing: readonly number[] };

const rest: SealPose = { opacity: 1, scale: 1, translateY: 0 };

// Signature moment (DESIGN.md): only approved proofs stamp a seal; rejected/pending stay quiet.
export function sealMotion(status: Verdict['status'], reducedMotion: boolean): SealSpec | null {
  if (status !== 'approved') return null;
  return reducedMotion
    ? { label: 'Proof sealed', from: { ...rest, opacity: 0 }, to: rest, duration: motion.duration.fast, easing: motion.easing.enter }
    : { label: 'Proof sealed', from: { opacity: 0, scale: 1.35, translateY: -12 }, to: rest, duration: motion.duration.base, easing: motion.easing.enter };
}

export type SealFeedback = {
  sound?: { play(cue: 'seal.stamp'): void };
  haptics?: { impact(cue: 'seal.stamp'): void };
  muted?: boolean;
};

export function triggerSealFeedback({ sound, haptics, muted = false }: SealFeedback = {}): void {
  if (!muted) sound?.play('seal.stamp');
  haptics?.impact('seal.stamp');
}
