import type { Rank } from './types.ts';

// TUNABLE PLACEHOLDERS: total XP at which a rank's floor starts.
export const RANK_THRESHOLDS: Record<Rank, number> = { E: 0, D: 500, C: 1500, B: 4000, A: 10000, S: 25000 };
const ORDER: readonly Rank[] = ['E', 'D', 'C', 'B', 'A', 'S'];

export type PlayerState = { rank: Rank; totalXp: number };

export const rankFloor = (rank: Rank): number => RANK_THRESHOLDS[rank];

/** The rank above, or null at the S cap. */
export function nextRank(rank: Rank): Rank | null {
  return ORDER[ORDER.indexOf(rank) + 1] ?? null;
}

/** XP still needed to reach the next rank's threshold; 0 at the cap or once reached. */
export function xpToNextRank(rank: Rank, totalXp: number): number {
  const next = nextRank(rank);
  return next === null ? 0 : Math.max(0, RANK_THRESHOLDS[next] - totalXp);
}

export type TrialEligibility = { eligible: boolean; reason: 'eligible' | 'max_rank' | 'open_trial' | 'below_threshold' | 'cooldown' };

/** Rank moves only through a passed Rank Trial; this says whether one may start. */
export function trialEligibility(s: {
  rank: Rank;
  totalXp: number;
  openTrial: boolean;
  /** Epoch ms before which a retry is blocked (see `retryAllowedAt`); omit when none. */
  cooldownUntil?: number;
  now?: number;
}): TrialEligibility {
  if (nextRank(s.rank) === null) return { eligible: false, reason: 'max_rank' };
  if (s.openTrial) return { eligible: false, reason: 'open_trial' };
  if (xpToNextRank(s.rank, s.totalXp) > 0) return { eligible: false, reason: 'below_threshold' };
  if (s.cooldownUntil !== undefined && (s.now ?? 0) < s.cooldownUntil) return { eligible: false, reason: 'cooldown' };
  return { eligible: true, reason: 'eligible' };
}

/** Adds XP (never negative). Never changes rank: only a passed trial does. */
export function applyAward(state: PlayerState, xp: number): PlayerState {
  return { rank: state.rank, totalXp: state.totalXp + Math.max(0, xp) };
}
