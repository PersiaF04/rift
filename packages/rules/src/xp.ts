import type { Effort, TaskType } from './types.ts';

// TUNABLE PLACEHOLDERS: balance review owns these numbers. Rows: task type; columns: effort 1, 2, 3.
export const XP_TABLE: Record<TaskType, readonly [number, number, number]> = {
  chore: [10, 25, 50],
  study: [15, 35, 70],
  workout: [15, 35, 65],
  reading: [10, 30, 60],
  coding: [20, 45, 90],
};

export function xpFor(taskType: TaskType, effort: Effort): number {
  return XP_TABLE[taskType][(effort - 1) as 0 | 1 | 2];
}
