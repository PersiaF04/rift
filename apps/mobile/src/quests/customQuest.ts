import type { Cadence, NewQuest, ProofKind, QuestKind } from '../api/types.ts';

// Non-camera proof kinds are always allowed; camera proof requires per-task-type gate approval (E5.R4, docs/decisions.md).
export const allowedProofKinds: readonly ProofKind[] = ['housemate', 'linked_service', 'recall'];

export const allowedProofKindsFor = (
  kind: QuestKind,
  cameraApprovedKinds: readonly QuestKind[] = [],
): readonly ProofKind[] => (cameraApprovedKinds.includes(kind) ? ['camera', ...allowedProofKinds] : allowedProofKinds);

export type CustomQuestDraft = {
  title: string;
  kind: QuestKind;
  effort: number;
  cadence: Cadence;
  proofKind: string;
};

export type FieldErrors = Partial<Record<'title' | 'effort' | 'cadence' | 'proofKind', string>>;

export type ValidationResult =
  | { ok: true; value: NewQuest }
  | { ok: false; errors: FieldErrors };

export function validateCustomQuest(
  draft: CustomQuestDraft,
  allowed: readonly ProofKind[] = allowedProofKindsFor(draft.kind),
): ValidationResult {
  const errors: FieldErrors = {};
  const title = draft.title.trim();
  if (!title) errors.title = 'Enter a quest title.';
  else if (title.length < 3) errors.title = 'Use at least 3 characters.';
  else if (title.length > 60) errors.title = 'Keep the title under 60 characters.';

  if (draft.effort !== 1 && draft.effort !== 2 && draft.effort !== 3) errors.effort = 'Pick effort 1, 2 or 3.';
  if (draft.cadence !== 'daily' && draft.cadence !== 'weekly') errors.cadence = 'Pick daily or weekly.';
  if (!allowed.includes(draft.proofKind as ProofKind)) errors.proofKind = 'That proof kind is not allowed by the gate.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { title, kind: draft.kind, effort: draft.effort as 1 | 2 | 3, cadence: draft.cadence, proofKind: draft.proofKind as ProofKind },
  };
}
