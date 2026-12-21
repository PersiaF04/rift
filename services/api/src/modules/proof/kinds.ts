import { randomUUID } from 'node:crypto';

// TUNABLE PLACEHOLDERS: server-owned XP strength factors per non-camera proof kind (E3.R2).
export const PROOF_STRENGTH = { linked_service: 0.9, housemate: 0.6, recall: 0.7 } as const;
export type NonCameraProofKind = keyof typeof PROOF_STRENGTH;
export type LinkedServiceProvider = 'github' | 'leetcode' | 'goodreads';
export type NonCameraStatus = 'pending_verification' | 'awaiting_confirmation';
export type LinkedServiceProof = { kind: 'linked_service'; riftId: string; provider: LinkedServiceProvider; externalEventId: string; occurredAt: string };
export type HousemateTapProof = { kind: 'housemate'; riftId: string; householdId: string; witnessPlayerId: string };
export type RecallAnswer = { questionId: string; transcript: string };
export type SpokenRecallProof = { kind: 'recall'; riftId: string; subjectId: string; answers: readonly [RecallAnswer, RecallAnswer] };
export type NonCameraProofInput = LinkedServiceProof | HousemateTapProof | SpokenRecallProof;
export type NonCameraProofRecord = {
  id: string; playerId: string; riftId: string; idempotencyKey: string; kind: NonCameraProofKind;
  strengthFactor: number; status: NonCameraStatus; payload: NonCameraProofInput; createdAt: number;
};
export type NonCameraReceipt = { proofId: string; kind: NonCameraProofKind; strengthFactor: number; status: NonCameraStatus };
export type OutboxEvent = { topic: string; payload: Record<string, unknown>; createdAt: number };
export type IntakeError = { kind: 'invalid_contract'; reason: string } | { kind: 'duplicate_external_event' } | { kind: 'duplicate_subject' };
export type IntakeResult = { ok: true; receipt: NonCameraReceipt } | { ok: false; error: IntakeError };

const PROVIDERS = new Set<string>(['github', 'leetcode', 'goodreads']);
const nonEmpty = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0;
export const strengthFor = (kind: NonCameraProofKind): number => PROOF_STRENGTH[kind];
export const strengthXp = (baseXp: number, kind: NonCameraProofKind): number => Math.floor(baseXp * PROOF_STRENGTH[kind]);

export function validateNonCameraProof(playerId: string, idempotencyKey: string, input: NonCameraProofInput): string | null {
  if (!nonEmpty(playerId)) return 'missing_player';
  if (!nonEmpty(idempotencyKey)) return 'missing_idempotency_key';
  if (!input || !nonEmpty(input.riftId)) return 'missing_rift';
  if (input.kind === 'linked_service') {
    if (!PROVIDERS.has(input.provider)) return 'invalid_provider';
    if (!nonEmpty(input.externalEventId)) return 'missing_external_event';
    return !nonEmpty(input.occurredAt) || Number.isNaN(Date.parse(input.occurredAt)) ? 'invalid_timestamp' : null;
  }
  if (input.kind === 'housemate') {
    if (!nonEmpty(input.householdId)) return 'missing_household';
    if (!nonEmpty(input.witnessPlayerId)) return 'missing_witness';
    return input.witnessPlayerId === playerId ? 'self_witness_forbidden' : null;
  }
  if (input.kind === 'recall') {
    if (!nonEmpty(input.subjectId)) return 'missing_subject';
    if (!Array.isArray(input.answers) || input.answers.length !== 2) return 'recall_requires_two_answers';
    const [a, b] = input.answers;
    if (!nonEmpty(a?.questionId) || !nonEmpty(a?.transcript) || !nonEmpty(b?.questionId) || !nonEmpty(b?.transcript)) return 'invalid_recall_answer';
    return a.questionId === b.questionId ? 'duplicate_recall_question' : null;
  }
  return 'unknown_kind';
}

type CommitResult = { ok: true; record: NonCameraProofRecord } | { ok: false; reason: 'duplicate_external_event' | 'duplicate_subject' };

/** Port: SERIALIZABLE commit with UNIQUE(player_id, idempotency_key), anti-replay key, and outbox row. */
export interface NonCameraProofStore {
  commit(record: NonCameraProofRecord, dedupeKey: string | null): Promise<CommitResult>;
}

export function createMemoryNonCameraProofStore() {
  const records = new Map<string, NonCameraProofRecord>(), byKey = new Map<string, string>();
  const dedupe = new Set<string>(), outbox: OutboxEvent[] = [];
  let lock = Promise.resolve();
  const keyOf = (p: string, k: string) => `${p}\0${k}`;

  const store: NonCameraProofStore = {
    commit(record, dedupeKey) {
      const run = async (): Promise<CommitResult> => {
        const hit = byKey.get(keyOf(record.playerId, record.idempotencyKey));
        if (hit) return { ok: true, record: records.get(hit)! };
        if (dedupeKey && dedupe.has(dedupeKey)) {
          return { ok: false, reason: record.kind === 'linked_service' ? 'duplicate_external_event' : 'duplicate_subject' };
        }
        records.set(record.id, record);
        byKey.set(keyOf(record.playerId, record.idempotencyKey), record.id);
        if (dedupeKey) dedupe.add(dedupeKey);
        const { id: proofId, playerId, riftId, kind, strengthFactor, createdAt } = record;
        outbox.push({ topic: `proof.${kind}.submitted`, payload: { proofId, playerId, riftId, kind, strengthFactor }, createdAt });
        return { ok: true, record };
      };
      const next = lock.then(run, run);
      lock = next.then(() => undefined, () => undefined);
      return next;
    },
  };
  return { store, records, outbox };
}

export type NonCameraIntakeDeps = { store: NonCameraProofStore; now: () => number; newId?: () => string };
export async function submitNonCameraProof(
  deps: NonCameraIntakeDeps, playerId: string, idempotencyKey: string, input: NonCameraProofInput,
): Promise<IntakeResult> {
  const err = validateNonCameraProof(playerId, idempotencyKey, input);
  if (err) return { ok: false, error: { kind: 'invalid_contract', reason: err } };
  const status: NonCameraStatus = input.kind === 'housemate' ? 'awaiting_confirmation' : 'pending_verification';
  const record: NonCameraProofRecord = {
    id: (deps.newId ?? randomUUID)(), playerId, riftId: input.riftId, idempotencyKey,
    kind: input.kind, strengthFactor: PROOF_STRENGTH[input.kind], status, payload: input, createdAt: deps.now(),
  };
  const dedupeKey = input.kind === 'linked_service' ? `linked:${input.provider}:${input.externalEventId}`
    : input.kind === 'recall' ? `recall:${playerId}:${input.subjectId}` : null;
  const res = await deps.store.commit(record, dedupeKey);
  if (!res.ok) return { ok: false, error: { kind: res.reason } };
  const { id: proofId, kind, strengthFactor, status: finalStatus } = res.record;
  return { ok: true, receipt: { proofId, kind, strengthFactor, status: finalStatus } };
}
