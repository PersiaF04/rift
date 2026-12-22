import { motion } from '../theme/tokens.ts';

export type OverlayPhase = 'enter' | 'dismiss';
export type SlidePose = { opacity: number; translateY: number };
export type SlideSpec = {
  from: SlidePose;
  to: SlidePose;
  duration: number;
  easing: readonly number[];
};

// Pure motion specs for overlays; reduced motion removes travel and cross-fades only.
export function slideMotion(distance: number, enterDuration: number, phase: OverlayPhase, reducedMotion: boolean): SlideSpec {
  const offset = reducedMotion ? 0 : distance;
  const rest: SlidePose = { opacity: 1, translateY: 0 };
  const hidden: SlidePose = { opacity: 0, translateY: offset };
  return phase === 'enter'
    ? { from: hidden, to: rest, duration: reducedMotion ? motion.duration.fast : enterDuration, easing: motion.easing.enter }
    : { from: rest, to: hidden, duration: motion.duration.fast, easing: motion.easing.exit };
}

export const sheetMotion = (phase: OverlayPhase, reducedMotion: boolean): SlideSpec =>
  slideMotion(24, motion.duration.base, phase, reducedMotion);

export const toastMotion = (phase: OverlayPhase, reducedMotion: boolean): SlideSpec =>
  slideMotion(12, motion.duration.fast, phase, reducedMotion);
