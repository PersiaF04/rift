import type { Rank } from '../api/types.ts';
import { border, rankColors } from '../theme/tokens.ts';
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
export const panelTag = (kicker?: string) => (kicker ? `[ ${kicker.toUpperCase()} ]` : undefined);
export const alertAnnouncement = (title: string, kicker = 'SYSTEM') => `${kicker}. ${title}`;
