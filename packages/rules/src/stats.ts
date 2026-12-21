import type { Effort, Stat, TaskType } from './types.ts';

export const STATS: readonly Stat[] = ['discipline', 'focus', 'order', 'knowledge', 'vitality'];

export type Stats = Record<Stat, number>;

export type StatEvent =
  | { kind: 'task'; taskType: TaskType; effort: Effort }
  | { kind: 'rest'; days?: number };

// TUNABLE PLACEHOLDERS: balance review owns these numbers. Base stat gain at effort 1; multiplied by effort.
export const STAT_WEIGHTS: Record<TaskType, Readonly<Partial<Record<Stat, number>>>> = {
  chore: { order: 2, discipline: 1 },
  study: { knowledge: 2, focus: 1 },
  workout: { vitality: 2, discipline: 1 },
  reading: { knowledge: 2, focus: 1 },
  coding: { focus: 2, knowledge: 1 },
};

export function emptyStats(): Stats {
  return { discipline: 0, focus: 0, order: 0, knowledge: 0, vitality: 0 };
}

/** Stat delta for clearing a task of the given kind and effort. */
export function statsForTask(taskType: TaskType, effort: Effort): Stats {
  const w = STAT_WEIGHTS[taskType];
  return {
    discipline: (w.discipline ?? 0) * effort,
    focus: (w.focus ?? 0) * effort,
    order: (w.order ?? 0) * effort,
    knowledge: (w.knowledge ?? 0) * effort,
    vitality: (w.vitality ?? 0) * effort,
  };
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
