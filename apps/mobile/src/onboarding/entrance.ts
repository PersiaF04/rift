import { motion } from '../theme/tokens.ts';

export const stages = ['frame', 'glow', 'heading', 'visual', 'body', 'actions'] as const;
export type Stage = (typeof stages)[number];
export type StageTiming = { delay: number; duration: number };

const { instant, fast, base, slow } = motion.duration;

// The frame draws on, the glow builds while the heading types in, then the rest arrives.
const full: Record<Stage, StageTiming> = {
  frame: { delay: instant, duration: slow },
  glow: { delay: slow, duration: slow * 2 },
  heading: { delay: slow, duration: slow * 2 },
  visual: { delay: slow * 2, duration: slow * 2 },
  body: { delay: slow * 3, duration: base },
  actions: { delay: slow * 3, duration: base },
};

const atOnce: StageTiming = { delay: instant, duration: instant };
const fade: StageTiming = { delay: instant, duration: fast };
const reduced: Record<Stage, StageTiming> = {
  frame: atOnce, glow: atOnce, heading: fade, visual: fade, body: fade, actions: fade,
};

export const entrance = (reducedMotion: boolean): Record<Stage, StageTiming> => (reducedMotion ? reduced : full);

export const typedCount = (text: string, progress: number) =>
  Math.round(Math.min(1, Math.max(0, progress)) * text.length);
