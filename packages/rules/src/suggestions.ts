import type { Effort, TaskType } from './types.ts';

export type EnergyLevel = 'low' | 'medium' | 'high';
export type RotaTurn = { memberId: string; day: number };

export type RiftCandidate = {
  id: string;
  taskType: TaskType;
  effort: Effort;
  waitingMinutes: number;
  rotaTurn?: RotaTurn;
};

export type SuggestionContext = {
  playerId: string;
  day: number;
  energy: EnergyLevel;
};

export const MAX_SUGGESTIONS = 3;

const TARGET_EFFORT: Record<EnergyLevel, Effort> = { low: 1, medium: 2, high: 3 };
const HALF_WAIT_MINUTES = 240;
const ROTA_PRIORITY = 10;

export function isPlayersRotaChore(candidate: RiftCandidate, ctx: SuggestionContext): boolean {
  return (
    candidate.taskType === 'chore' &&
    candidate.rotaTurn !== undefined &&
    candidate.rotaTurn.memberId === ctx.playerId &&
    candidate.rotaTurn.day === ctx.day
  );
}

/** Pure ranking score: player's rota-turn chores first, then energy fit, then waiting time. */
export function scoreRiftSuggestion(candidate: RiftCandidate, ctx: SuggestionContext): number {
  const rota = isPlayersRotaChore(candidate, ctx) ? ROTA_PRIORITY : 0;
  const energyFit = 2 - Math.abs(candidate.effort - TARGET_EFFORT[ctx.energy]);
  const wait = Number.isFinite(candidate.waitingMinutes) && candidate.waitingMinutes > 0 ? candidate.waitingMinutes : 0;
  return rota + energyFit + wait / (wait + HALF_WAIT_MINUTES);
}

/** Returns at most three Rift suggestions ranked by rota turn, energy fit and what's waiting (E2.R5). */
export function rankRiftSuggestions(
  candidates: readonly RiftCandidate[],
  ctx: SuggestionContext,
): RiftCandidate[] {
  return candidates
    .map((candidate) => ({ candidate, score: scoreRiftSuggestion(candidate, ctx) }))
    .sort((a, b) =>
      b.score - a.score ||
      a.candidate.effort - b.candidate.effort ||
      (a.candidate.id < b.candidate.id ? -1 : a.candidate.id > b.candidate.id ? 1 : 0),
    )
    .slice(0, MAX_SUGGESTIONS)
    .map((entry) => entry.candidate);
}
