import type { Member } from '../api/types.ts';

export type WeightedChore = { name: string; effort: 1 | 2 | 3 };
export type FairAssignment = { chore: string; effort: 1 | 2 | 3; member: Member };

export const DEFAULT_CHORES: readonly WeightedChore[] = [
  { name: 'Bathroom', effort: 3 }, { name: 'Floors', effort: 2 },
  { name: 'Dishes', effort: 2 }, { name: 'Bins', effort: 1 },
];
export const MAX_SETUP_MS = 180_000;

export function parseMembers(raw: string, leadName = 'Persia'): Member[] {
  const seen = new Set<string>();
  const out: Member[] = [];
  for (const name of [leadName, ...raw.split(/[,\n]+/)].map((s) => s.trim()).filter(Boolean)) {
    const id = `m-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (!seen.has(id)) { seen.add(id); out.push({ id, name }); }
    if (out.length === 4) break;
  }
  return out;
}

// Effort-fair greedy least-loaded assignment (heaviest chore first), mirroring @rift/rules planWeek.
export function fairAssignments(members: readonly Member[], chores: readonly WeightedChore[]): FairAssignment[] {
  if (!members.length || !chores.length) return [];
  const sorted = [...members].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const load = Object.fromEntries(sorted.map((m) => [m.id, 0]));
  return [...chores].sort((a, b) => b.effort - a.effort || (a.name < b.name ? -1 : 1)).map((c) => {
    let pick = sorted[0];
    for (const m of sorted) if (load[m.id] < load[pick.id]) pick = m;
    load[pick.id] += c.effort;
    return { chore: c.name, effort: c.effort, member: pick };
  });
}
