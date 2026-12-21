import type { ApiError, IdempotencyKey, ProofReceipt, Verdict } from '../api/types.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';

// Spoken Recall check (E5.R3, E7.R2) and Keeper verdict readout.
// Two questions answered by voice or typed fallback; transcripts stay editable before submit,
// and the server decides every reward via submitProof with a client idempotency key.
export type RecallPrompt = { riftId: string; questions: readonly [string, string] };

export const defaultRecallPrompt = (riftId = 'rift-desk'): RecallPrompt => ({
  riftId,
  questions: ['What was the main idea you just finished?', 'Name one concrete detail you can apply today.'],
});

export type RecallState =
  | { kind: 'asking'; index: 0 | 1; answers: [string, string] }
  | { kind: 'review'; answers: [string, string] }
  | { kind: 'submitting'; answers: [string, string] }
  | { kind: 'submitted'; receipt: ProofReceipt }
  | { kind: 'failed'; answers: [string, string]; error: ApiError };

export const startRecall = (): RecallState => ({ kind: 'asking', index: 0, answers: ['', ''] });

export function recordRecallAnswer(state: RecallState, text: string, slot?: 0 | 1): RecallState {
  if (state.kind === 'submitted' || state.kind === 'submitting') return state;
  const answers: [string, string] = [...state.answers];
  if (state.kind === 'asking' && slot === undefined) {
    answers[state.index] = text;
    if (!text.trim()) return { ...state, answers };
    return state.index === 0 ? { kind: 'asking', index: 1, answers } : { kind: 'review', answers };
  }
  answers[slot ?? 0] = text;
  return { kind: 'review', answers };
}

export const canSubmitRecall = (state: RecallState): boolean =>
  (state.kind === 'review' || state.kind === 'failed')
  && state.answers[0].trim().length > 0 && state.answers[1].trim().length > 0;

export async function submitRecallProof(
  provider: Pick<RiftProvider, 'submitProof'>, riftId: string, state: RecallState, key: IdempotencyKey,
): Promise<RecallState> {
  if (!canSubmitRecall(state) || state.kind === 'submitted' || state.kind === 'submitting') return state;
  const res = await provider.submitProof({ riftId, kind: 'recall' }, key);
  return res.ok ? { kind: 'submitted', receipt: res.value } : { kind: 'failed', answers: state.answers, error: res.error };
}

export function verdictSpeech(v: Verdict): string {
  if (v.status === 'approved') {
    return v.rankUp ? `Proof approved. ${v.xpAwarded} XP awarded. Rank ${v.rankUp} reached.` : `Proof approved. ${v.xpAwarded} XP awarded.`;
  }
  if (v.status === 'rejected') return `Proof rejected. ${v.reason} Say Appeal or tap Appeal for a second look.`;
  return v.estimateSeconds
    ? `Pending verification. Expect a verdict in about ${Math.ceil(v.estimateSeconds)} seconds.`
    : 'Pending verification. Your proof is safe; XP lands once the server checks it.';
}
