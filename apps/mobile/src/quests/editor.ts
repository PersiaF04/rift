import type { Cadence, NewQuest, ProofKind, QuestKind } from '../api/types.ts';

// S27 custom quest editor rules (E5). Mirrors services/api/src/modules/quests-rota/custom-quests.ts;
// the server stays authoritative and re-validates every save.
export const MAX_TITLE = 80;

export type QuestDraft = { title: string; kind: QuestKind; effort: 1 | 2 | 3; cadence: Cadence; proofKind: ProofKind };
export type QuestErrors = { title?: 'title_required' | 'title_too_long'; proofKind?: 'proof_kind_not_allowed' };
export type Validation = { ok: true; value: NewQuest } | { ok: false; errors: QuestErrors };

// Camera is never offered here: no task type has passed the verification gate, so it is closed (fail closed).
const PROOF_KINDS: Record<QuestKind, readonly ProofKind[]> = {
  chore: ['housemate'],
  coding: ['housemate', 'linked_service'],
  reading: ['housemate', 'recall'],
};

export const proofKindsFor = (kind: QuestKind): readonly ProofKind[] => PROOF_KINDS[kind];

export const draftFor = (kind: QuestKind): QuestDraft =>
  ({ title: '', kind, effort: 1, cadence: 'daily', proofKind: PROOF_KINDS[kind][0] });

export function validateQuest(draft: QuestDraft): Validation {
  const title = draft.title.trim();
  const errors: QuestErrors = {};
  if (!title) errors.title = 'title_required';
  else if (title.length > MAX_TITLE) errors.title = 'title_too_long';
  if (!PROOF_KINDS[draft.kind].includes(draft.proofKind)) errors.proofKind = 'proof_kind_not_allowed';
  if (errors.title || errors.proofKind) return { ok: false, errors };
  return { ok: true, value: { title, kind: draft.kind, effort: draft.effort, cadence: draft.cadence, proofKind: draft.proofKind } };
}

// Changing the kind keeps the proof kind only while it is still allowed.
export const withKind = (draft: QuestDraft, kind: QuestKind): QuestDraft =>
  ({ ...draft, kind, proofKind: PROOF_KINDS[kind].includes(draft.proofKind) ? draft.proofKind : PROOF_KINDS[kind][0] });

// The editor's radio groups, in screen order, with the chosen value of each.
export const QUEST_KINDS: readonly QuestKind[] = ['chore', 'coding', 'reading'];
export type ChoiceField = 'kind' | 'effort' | 'cadence' | 'proofKind';
export type ChoiceGroup = { field: ChoiceField; options: readonly string[]; value: string };
export const choiceGroups = (draft: QuestDraft): readonly ChoiceGroup[] => [
  { field: 'kind', options: QUEST_KINDS, value: draft.kind },
  { field: 'effort', options: ['1', '2', '3'], value: String(draft.effort) },
  { field: 'cadence', options: ['daily', 'weekly'], value: draft.cadence },
  { field: 'proofKind', options: PROOF_KINDS[draft.kind], value: draft.proofKind },
];

// Applies one radio pick; an option the group does not offer leaves the draft as it was.
export function choose(draft: QuestDraft, field: ChoiceField, value: string): QuestDraft {
  const group = choiceGroups(draft).find((g) => g.field === field);
  if (!group?.options.includes(value)) return draft;
  if (field === 'kind') return withKind(draft, value as QuestKind);
  if (field === 'effort') return { ...draft, effort: Number(value) as 1 | 2 | 3 };
  if (field === 'cadence') return { ...draft, cadence: value as Cadence };
  return { ...draft, proofKind: value as ProofKind };
}
