import { fairShare, planWeek, type Chore } from '@rift/rules';

import type { HouseholdDraft, Member } from '../api/types.ts';

export const MIN_MEMBERS = 2;
export const MAX_MEMBERS = 6;
export const DEFAULT_MEMBERS = 4;

export type ChorePick = { name: string; effort: 1 | 2 | 3 };
export type WeightedChore = ChorePick;
export type FairAssignment = { chore: string; effort: 1 | 2 | 3; member: Member };
export type SetupDraft = { houseName: string; members: string[]; chores: ChorePick[] };
export type DraftProblem = 'house_name' | 'member_count' | 'member_name' | 'member_duplicate' | 'no_chores' | 'chore_name' | 'chore_duplicate';

export const DEFAULT_CHORES: readonly WeightedChore[] = [
  { name: 'Bathroom', effort: 3 }, { name: 'Floors', effort: 2 }, { name: 'Dishes', effort: 2 }, { name: 'Bins', effort: 1 },
];

export function parseMembers(raw: string, leadName: string): Member[] {
  const seen = new Set<string>(), out: Member[] = [];
  for (const name of [leadName, ...raw.split(/[,\n]+/)].map((s) => s.trim()).filter(Boolean)) {
    const id = `m-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (!seen.has(id)) { seen.add(id); out.push({ id, name }); }
    if (out.length === 4) break;
  }
  return out;
}

// Effort-fair greedy least-loaded assignment (heaviest chore first), mirroring @rift/rules planWeek.
export function fairAssignments(members: readonly Member[], chores: readonly WeightedChore[]): FairAssignment[] {
  const sorted = [...members].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const [first] = sorted;
  if (!first || !chores.length) return [];
  const load = new Map(sorted.map((m) => [m.id, 0]));
  const loadOf = (m: Member) => load.get(m.id) ?? 0;
  return [...chores].sort((a, b) => b.effort - a.effort || (a.name < b.name ? -1 : 1)).map((c) => {
    let pick = first;
    for (const m of sorted) if (loadOf(m) < loadOf(pick)) pick = m;
    load.set(pick.id, loadOf(pick) + c.effort);
    return { chore: c.name, effort: c.effort, member: pick };
  });
}

export const emptyDraft = (n: number = DEFAULT_MEMBERS): SetupDraft => ({
  houseName: '', members: Array.from({ length: Math.min(MAX_MEMBERS, Math.max(MIN_MEMBERS, n)) }, () => ''), chores: [],
});

const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
const dupes = (names: string[]) => new Set(names.map((n) => n.toLowerCase())).size !== names.length;

// Every problem at once, so the form can mark all fields in one pass.
export function validateDraft(d: SetupDraft): DraftProblem[] {
  const members = d.members.map(clean);
  const chores = d.chores.map((c) => clean(c.name));
  const out: DraftProblem[] = [];
  if (!clean(d.houseName)) out.push('house_name');
  if (members.length < MIN_MEMBERS || members.length > MAX_MEMBERS) out.push('member_count');
  if (members.some((m) => !m)) out.push('member_name');
  else if (dupes(members)) out.push('member_duplicate');
  if (!chores.length) out.push('no_chores');
  else if (chores.some((c) => !c)) out.push('chore_name');
  else if (dupes(chores)) out.push('chore_duplicate');
  return out;
}

const choreId = (i: number) => `c${i}`;
const memberId = (i: number) => `m${i}`;

// Preview of week 0 with the shared rules; the server still decides the real rota (E6.R2).
export function previewRota(d: SetupDraft) {
  const chores: Chore[] = d.chores.map((c, i) => ({ id: choreId(i), effort: c.effort }));
  const members = d.members.map((_, i) => memberId(i));
  const plan = planWeek({ members, chores, loads: {}, weekIndex: 0 });
  const load = Object.fromEntries(members.map((m) => [m, 0]));
  // planWeek assigns every chore to one of `members`, so the fallbacks below never run in practice.
  for (const c of chores) { const owner = plan[c.id]; if (owner !== undefined) load[owner] = (load[owner] ?? 0) + c.effort; }
  const nameOf = (id: string | undefined) => clean(d.members[id === undefined ? -1 : members.indexOf(id)] ?? '');
  return {
    assignments: d.chores.map((c, i) => ({ chore: clean(c.name), member: nameOf(plan[choreId(i)]) })),
    loads: d.members.map((name, i) => ({ member: clean(name), effort: load[memberId(i)] ?? 0 })),
    fairShare: fairShare(members.length, chores),
  };
}

// Only names and chores go out; ids, the rota and the invite code are the server's.
export const toCreateInput = (d: SetupDraft): HouseholdDraft => ({
  name: clean(d.houseName), members: d.members.map(clean), chores: d.chores.map((c) => ({ name: clean(c.name), effort: c.effort })),
});
