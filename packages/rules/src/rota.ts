import { addTo, tally } from './record.ts';
import type { Effort } from './types.ts';

export type Chore = { id: string; effort: Effort };
export type Loads = Readonly<Record<string, number>>; // cumulative effort per member id
export type Assignments = Readonly<Record<string, string>>; // chore id -> member id

/** Effort-weighted equal split of a set of chores. */
export function fairShare(memberCount: number, chores: readonly Chore[]): number {
  return memberCount === 0 ? 0 : chores.reduce((s, c) => s + c.effort, 0) / memberCount;
}

/**
 * Greedy least-loaded assignment: heaviest chore first (ties by chore id) to the member with the lowest
 * cumulative load. Load ties go to the member whose id comes first in the order rotated by weekIndex, so
 * equal members take turns. Pure: time and week arrive as arguments.
 */
export function planWeek(a: { members: readonly string[]; chores: readonly Chore[]; loads: Loads; weekIndex: number }): Assignments {
  const sorted = [...a.members].sort();
  if (sorted.length === 0) return {};
  const shift = ((a.weekIndex % sorted.length) + sorted.length) % sorted.length;
  const order = [...sorted.slice(shift), ...sorted.slice(0, shift)];
  const load: Record<string, number> = Object.fromEntries(order.map((m) => [m, a.loads[m] ?? 0]));
  const chores = [...a.chores].sort((x, y) => y.effort - x.effort || (x.id < y.id ? -1 : 1));
  const out: Record<string, string> = {};
  for (const c of chores) {
    let pick = order[0]!; // members is non-empty here
    for (const m of order) if (tally(load, m) < tally(load, pick)) pick = m;
    out[c.id] = pick;
    addTo(load, pick, c.effort);
  }
  return out;
}

/** Loads after a week's assignments: previous loads plus each member's chore effort. */
export function loadsAfter(loads: Loads, chores: readonly Chore[], assignments: Assignments): Record<string, number> {
  const out: Record<string, number> = { ...loads };
  for (const c of chores) {
    const who = assignments[c.id];
    if (who !== undefined) addTo(out, who, c.effort);
  }
  return out;
}

export type SwapResult = { ok: true; assignments: Assignments } | { ok: false; reason: 'unknown_chore' | 'same_chore' | 'same_member' };

/**
 * A mutual exchange: the holders of two chores trade them. Effort differences are compensated through
 * loads (loadsAfter charges the heavier chore to whoever now holds it), so totals stay consistent.
 */
export function applySwap(assignments: Assignments, choreA: string, choreB: string): SwapResult {
  if (choreA === choreB) return { ok: false, reason: 'same_chore' };
  const a = assignments[choreA];
  const b = assignments[choreB];
  if (a === undefined || b === undefined) return { ok: false, reason: 'unknown_chore' };
  if (a === b) return { ok: false, reason: 'same_member' };
  return { ok: true, assignments: { ...assignments, [choreA]: b, [choreB]: a } };
}
