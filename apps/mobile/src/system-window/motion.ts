import { motion } from '../theme/tokens.ts';

export type WindowPhase = 'enter' | 'idle' | 'dismiss';

export type Pose = { opacity: number; translateY: number; scale: number };

export type MotionSpec = {
  from: Pose;
  to: Pose;
  duration: number;
  easing: readonly number[];
  loop: boolean;
};

const rest: Pose = { opacity: 1, translateY: 0, scale: 1 };
const hidden: Pose = { opacity: 0, translateY: 16, scale: 0.96 };

// Full motion: the window snaps in, breathes while idle, and drops away on dismiss.
// Distances are placeholders until the direction (#11) defines the window's motion.
const full: Record<WindowPhase, MotionSpec> = {
  enter: { from: hidden, to: rest, duration: motion.duration.fast, easing: motion.easing.enter, loop: false },
  idle: { from: rest, to: { ...rest, opacity: 0.92 }, duration: motion.duration.slow * 4, easing: motion.easing.enter, loop: true },
  dismiss: { from: rest, to: hidden, duration: motion.duration.fast, easing: motion.easing.exit, loop: false },
};

// Reduced motion: no travel, no scale, no looping; enter and dismiss are a short cross-fade.
const reduced: Record<WindowPhase, MotionSpec> = {
  enter: { from: { ...rest, opacity: 0 }, to: rest, duration: motion.duration.fast, easing: motion.easing.enter, loop: false },
  idle: { from: rest, to: rest, duration: motion.duration.instant, easing: motion.easing.enter, loop: false },
  dismiss: { from: rest, to: { ...rest, opacity: 0 }, duration: motion.duration.fast, easing: motion.easing.exit, loop: false },
};

export function windowMotion(phase: WindowPhase, reducedMotion: boolean): MotionSpec {
  return (reducedMotion ? reduced : full)[phase];
}
