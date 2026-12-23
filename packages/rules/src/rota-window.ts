import { addTo, tally } from './record.ts';
import type { Chore } from './rota.ts';

/** A completed week for one member: post-swap/post-cover effort and the days they were available (0..7). */
export type WeekRecord = { week: number; load: number; availableDays: number };
export type WindowMember = { id: string; availableDays: number; history: readonly WeekRecord[]; maxEffort?: number };
export type WindowPlan =
  | { status: 'ok'; assignments: Record<string, string>; roundedTargets: Record<string, number>; loadsAfter: Record<string, number> }
  | { status: 'infeasible'; reason: 'no_members' | 'no_available_members' | 'capacity_exceeded'; assignments: Record<string, never>; unassigned?: string[] };

export const WINDOW_WEEKS = 4;
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Availability-adjusted rolling-window planner (docs/specs/rota-fairness.md sections 1-5). Pure and deterministic.
 * Comparisons use exact integer deficits D_m = l_m * A_total - E * A_m; members on holiday (availableDays 0)
 * get no chores but keep their history in the window, so returning causes no catch-up overload.
 */
export function planWindowWeek(a: { weekIndex: number; members: readonly WindowMember[]; chores: readonly Chore[]; windowWeeks?: number }): WindowPlan {
  const { weekIndex: w, members, chores } = a;
  if (chores.length === 0) return { status: 'ok', assignments: {}, roundedTargets: {}, loadsAfter: {} };
  if (members.length === 0) return { status: 'infeasible', reason: 'no_members', assignments: {} };
  if (members.every((m) => m.availableDays === 0)) return { status: 'infeasible', reason: 'no_available_members', assignments: {} };

  const start = Math.max(0, w - (a.windowWeeks ?? WINDOW_WEEKS) + 1);
  const sorted = [...members].sort((x, y) => cmp(x.id, y.id));
  const shift = ((w % sorted.length) + sorted.length) % sorted.length;
  const order = [...sorted.slice(shift), ...sorted.slice(0, shift)];

  const prior = new Map(order.map((m) => {
    const h = m.history.filter((r) => r.week >= start && r.week < w);
    return [m.id, { load: h.reduce((s, r) => s + r.load, 0), avail: h.reduce((s, r) => s + r.availableDays, 0) + m.availableDays }];
  }));
  const P = (id: string) => prior.get(id)!;
  const E = order.reduce((s, m) => s + P(m.id).load, 0) + chores.reduce((s, c) => s + c.effort, 0);
  const A = order.reduce((s, m) => s + P(m.id).avail, 0);

  const roundedTargets: Record<string, number> = Object.fromEntries(order.map((m) => [m.id, Math.floor((E * P(m.id).avail) / A)]));
  const extra = E - Object.values(roundedTargets).reduce((s, v) => s + v, 0);
  [...order].sort((x, y) => ((E * P(y.id).avail) % A) - ((E * P(x.id).avail) % A)).slice(0, extra).forEach((m) => addTo(roundedTargets, m.id, 1));

  const loadsAfter: Record<string, number> = Object.fromEntries(order.map((m) => [m.id, P(m.id).load]));
  const weekLoad: Record<string, number> = Object.fromEntries(order.map((m) => [m.id, 0]));
  const assignments: Record<string, string> = {};
  const unassigned: string[] = [];
  for (const c of [...chores].sort((x, y) => y.effort - x.effort || cmp(x.id, y.id))) {
    const eligible = order.filter((m) => m.availableDays > 0 && (m.maxEffort === undefined || tally(weekLoad, m.id) + c.effort <= m.maxEffort));
    if (eligible.length === 0) { unassigned.push(c.id); continue; }
    const deficit = (m: WindowMember) => tally(loadsAfter, m.id) * A - E * P(m.id).avail;
    eligible.sort((x, y) => deficit(x) - deficit(y) || tally(weekLoad, x.id) - tally(weekLoad, y.id)); // stable: rotated order is the last tie-break
    const pick = eligible[0]!.id; // eligible is non-empty here
    assignments[c.id] = pick;
    addTo(loadsAfter, pick, c.effort);
    addTo(weekLoad, pick, c.effort);
  }
  if (unassigned.length > 0) return { status: 'infeasible', reason: 'capacity_exceeded', unassigned, assignments: {} };
  return { status: 'ok', roundedTargets, assignments, loadsAfter };
}

/** Spec fairness metric: max over members with target > 0 of |l_m - T_m| / T_m, using exact T_m = E * A_m / A_total. */
export function fairnessDeviation(members: readonly { load: number; avail: number }[]): number {
  const E = members.reduce((s, m) => s + m.load, 0);
  const A = members.reduce((s, m) => s + m.avail, 0);
  if (A === 0) return 0;
  return members.reduce((worst, m) => {
    const t = (E * m.avail) / A;
    return t > 0 ? Math.max(worst, Math.abs(m.load - t) / t) : worst;
  }, 0);
}
