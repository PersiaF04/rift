import { fairShare, planWeek, type Chore } from '@rift/rules';

import type { HouseholdDraft } from '../api/types.ts';

export const MIN_MEMBERS = 2;
export const MAX_MEMBERS = 6;
export const DEFAULT_MEMBERS = 4;

export type ChorePick = { name: string; effort: 1 | 2 | 3 };
export type SetupDraft = { houseName: string; members: string[]; chores: ChorePick[] };
export type DraftProblem = 'house_name' | 'member_count' | 'member_name' | 'member_duplicate' | 'no_chores' | 'chore_name' | 'chore_duplicate';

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
  for (const c of chores) load[plan[c.id]] += c.effort;
  return {
    assignments: d.chores.map((c, i) => ({ chore: clean(c.name), member: clean(d.members[members.indexOf(plan[choreId(i)])]) })),
    loads: members.map((m, i) => ({ member: clean(d.members[i]), effort: load[m] })),
    fairShare: fairShare(members.length, chores),
  };
}

// Only names and chores go out; ids, the rota and the invite code are the server's.
export const toCreateInput = (d: SetupDraft): HouseholdDraft => ({
  name: clean(d.houseName), members: d.members.map(clean), chores: d.chores.map((c) => ({ name: clean(c.name), effort: c.effort })),
});
