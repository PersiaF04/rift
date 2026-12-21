import type { Rank } from '../api/types.ts';
import { border, motion, rankColors, space } from '../theme/tokens.ts';
import { rankTier, type RankTier } from './meters.ts';
export type RankMarkSize = 'sm' | 'md' | 'hero';
export type RankMarkSpec = {
  rank: Rank; tier: RankTier; accent: string; borderWidth: number; doubleFrame: boolean; label: string;
};
export function rankMarkSpec(rank: Rank): RankMarkSpec {
  const tier = rankTier(rank);
  return {
    rank, tier, accent: rankColors[rank],
    borderWidth: tier === 'plain' ? border.thin : border.thick,
    doubleFrame: tier === 'filled',
    label: `Rank ${rank}`,
  };
}
export function heroRankReveal(reducedMotion: boolean) {
  if (reducedMotion) {
    return {
      durationMs: motion.reduced.duration,
      easing: motion.easing.enter,
      from: { opacity: 1, scale: motion.reduced.scale, translateY: motion.reduced.travel },
      to: { opacity: 1, scale: 1, translateY: 0 },
    };
  }
  return {
    durationMs: motion.duration.slow,
    easing: motion.easing.enter,
    from: { opacity: 0, scale: 0.88, translateY: space[3] },
    to: { opacity: 1, scale: 1, translateY: 0 },
  };
}
export const panelTag = (kicker?: string) => (kicker ? `[ ${kicker.toUpperCase()} ]` : undefined);
export const alertAnnouncement = (title: string, kicker = 'SYSTEM') => `${kicker}. ${title}`;
