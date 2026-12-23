import type { SpotCheck } from '../api/types.ts';

export const isOpenCheck = (c: SpotCheck) => !c.confirmedBy && !c.questionedBy;

/** One-line outcome for a spot-check, shown under its chore. */
export const describeCheck = (c: SpotCheck) =>
  c.confirmedBy ? `Confirmed by ${c.confirmedBy}` : c.questionedBy ? `Questioned by ${c.questionedBy}` : 'Waiting for your check';

/** Splits spot-checks into the ones still waiting on a housemate and the ones already settled, keeping order. */
export function spotCheckGroups(checks: readonly SpotCheck[]): { pending: SpotCheck[]; resolved: SpotCheck[] } {
  return { pending: checks.filter(isOpenCheck), resolved: checks.filter((c) => !isOpenCheck(c)) };
}
