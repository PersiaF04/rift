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
