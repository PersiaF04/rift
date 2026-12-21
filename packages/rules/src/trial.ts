import type { Effort, Rank, TaskType } from './types.ts';
import { nextRank } from './rank.ts';
import type { PlayerState } from './rank.ts';

export type TargetRank = Exclude<Rank, 'E'>;
export type TrialTaskSpec = { taskType: TaskType; effort: Effort };
export type TrialTaskState = TrialTaskSpec & { id: string; status: 'pending' | 'approved' };
export type TrialStatus = 'open' | 'passed' | 'expired';

// TUNABLE PLACEHOLDERS: mixed task set per rank gate, rising in effort from D to S.
export const TRIAL_SETS: Record<TargetRank, readonly TrialTaskSpec[]> = {
  D: [
    { taskType: 'chore', effort: 2 },
    { taskType: 'study', effort: 2 },
  ],
  C: [
    { taskType: 'chore', effort: 2 },
    { taskType: 'coding', effort: 2 },
    { taskType: 'reading', effort: 2 },
  ],
  B: [
    { taskType: 'chore', effort: 3 },
    { taskType: 'coding', effort: 2 },
    { taskType: 'workout', effort: 3 },
  ],
  A: [
    { taskType: 'chore', effort: 3 },
    { taskType: 'coding', effort: 3 },
    { taskType: 'study', effort: 3 },
    { taskType: 'reading', effort: 2 },
  ],
  S: [
    { taskType: 'chore', effort: 3 },
    { taskType: 'study', effort: 3 },
    { taskType: 'workout', effort: 3 },
    { taskType: 'reading', effort: 3 },
    { taskType: 'coding', effort: 3 },
  ],
};

export const trialSetFor = (targetRank: TargetRank): readonly TrialTaskSpec[] => TRIAL_SETS[targetRank];

/** Server-decided pass rule: every task in the mixed set must be approved before expiry. */
export function evaluateTrial(tasks: readonly TrialTaskState[], expiresAt: number, now: number): TrialStatus {
  if (now >= expiresAt) return 'expired';
  return tasks.length > 0 && tasks.every((t) => t.status === 'approved') ? 'passed' : 'open';
}

/** Promotes a player one rank step on a passed trial; ignores skips, demotions or S cap. */
export function applyTrialPass(state: PlayerState, targetRank: Rank): PlayerState {
  return nextRank(state.rank) === targetRank ? { rank: targetRank, totalXp: state.totalXp } : state;
}
