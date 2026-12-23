import type { Rank } from '../api/types.ts';
import { border, colors, motion, rankColors, space, type Scheme } from '../theme/tokens.ts';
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
// Segment width for a ChoiceGroup: four options make a 2×2 grid, so a phone never shows three plus one stretched orphan.
export const segmentBasis = (count: number): number | `${number}%` => (count === 4 ? '40%' : 88);
export const panelTag = (kicker?: string) => (kicker ? `[ ${kicker.toUpperCase()} ]` : undefined);
export const alertAnnouncement = (title: string, kicker = 'SYSTEM') => `${kicker}. ${title}`;
// A picked option shows an accent edge plus a filled marker: solid action fill is kept for the screen's one primary button.
// Padding gives back what the heavier border takes, so picking never shifts the row.
export function choiceSpec(picked: boolean, scheme: Scheme) {
  const c = colors[scheme], borderWidth = picked ? border.thick : border.thin;
  return {
    box: { backgroundColor: c.ground, borderColor: picked ? c.action : c.border, borderWidth, padding: space[3] - borderWidth },
    marker: { borderColor: picked ? c.action : c.border, backgroundColor: picked ? c.action : 'transparent' },
  };
}
