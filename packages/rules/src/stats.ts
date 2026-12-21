import type { Effort, Stat, TaskType } from './types.ts';

export const STATS: readonly Stat[] = ['discipline', 'focus', 'order', 'knowledge', 'vitality'];

export type Stats = Record<Stat, number>;

export type StatMapping = { readonly primary: Stat; readonly secondary: Stat };

export type StatEvent =
  | { kind: 'task'; taskType: TaskType; effort: Effort }
  | { kind: 'rest'; days?: number };

// E4.R3 (docs/prd/progression.md): primary stat gets +effort, secondary stat gets +1.
export const STAT_MAPPINGS: Record<TaskType, StatMapping> = {
  chore: { primary: 'order', secondary: 'discipline' },
  study: { primary: 'discipline', secondary: 'knowledge' },
  workout: { primary: 'vitality', secondary: 'discipline' },
  reading: { primary: 'knowledge', secondary: 'focus' },
  coding: { primary: 'focus', secondary: 'knowledge' },
};

export function emptyStats(): Stats {
  return { discipline: 0, focus: 0, order: 0, knowledge: 0, vitality: 0 };
}

/** Stat delta for clearing a task: +effort to primary stat, +1 to secondary stat. */
export function statsForTask(taskType: TaskType, effort: Effort): Stats {
  const { primary, secondary } = STAT_MAPPINGS[taskType];
  const delta = emptyStats();
  delta[primary] += effort;
  delta[secondary] += 1;
  return delta;
}

/** Adds stat deltas (never negative) without mutating the input. */
export function applyStatDelta(stats: Stats, delta: Partial<Stats>): Stats {
  return {
    discipline: stats.discipline + Math.max(0, delta.discipline ?? 0),
    focus: stats.focus + Math.max(0, delta.focus ?? 0),
    order: stats.order + Math.max(0, delta.order ?? 0),
    knowledge: stats.knowledge + Math.max(0, delta.knowledge ?? 0),
    vitality: stats.vitality + Math.max(0, delta.vitality ?? 0),
  };
}

export function applyTaskStats(stats: Stats, taskType: TaskType, effort: Effort): Stats {
  return applyStatDelta(stats, statsForTask(taskType, effort));
}

/** Rest never decays stats; returns a fresh copy unchanged for any number of rest days. */
export function applyRest(stats: Stats, _days = 1): Stats {
  return { ...stats };
}

/** Folds a sequence of task completions and rest periods into final stats. */
export function applyStatHistory(initial: Stats, events: readonly StatEvent[]): Stats {
  let current: Stats = { ...initial };
  for (const event of events) {
    current = event.kind === 'task'
      ? applyTaskStats(current, event.taskType, event.effort)
      : applyRest(current, event.days);
  }
  return current;
}
