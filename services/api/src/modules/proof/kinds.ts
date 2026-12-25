// Contracts, XP strength factors and validation for non-camera proof kinds (E3.R2).
// Multipliers come from packages/rules so the server and app share one source of truth.
import { PROOF_CONFIG } from '@rift/rules';

export type NonCameraProofKind = 'linked_service' | 'housemate' | 'recall';
export type LinkedServiceProvider = 'github' | 'open_library' | 'csv_import';

export const LINKED_SERVICE_PROVIDERS: readonly LinkedServiceProvider[] = ['github', 'open_library', 'csv_import'];
export const MIN_RECALL_PROMPTS = 2;

export const PROOF_STRENGTH_FACTOR: Readonly<Record<NonCameraProofKind, number>> = {
  linked_service: PROOF_CONFIG.linkedServiceMultiplier,
  recall: PROOF_CONFIG.recallMultiplier,
  housemate: PROOF_CONFIG.confirmedMultiplier,
};

export type LinkedServiceProof = { kind: 'linked_service'; provider: LinkedServiceProvider; externalEventId: string; occurredAt: string; referenceUrl?: string };
export type HousemateTapProof = { kind: 'housemate'; householdId: string; confirmerId: string; tappedAt: string; note?: string };
export type SpokenRecallProof = { kind: 'recall'; audioRef: string; transcript: string; promptsAnswered: number; durationSeconds: number };
export type NonCameraProofInput = LinkedServiceProof | HousemateTapProof | SpokenRecallProof;

export type NonCameraSubmission = { idempotencyKey: string; playerId: string; riftId: string; proof: NonCameraProofInput };
export type NonCameraProofReceipt = { proofId: string; kind: NonCameraProofKind; status: 'pending_verification'; strengthFactor: number };
export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

export const strengthFactorFor = (kind: NonCameraProofKind): number => PROOF_STRENGTH_FACTOR[kind];
export const effectiveXpForKind = (baseXp: number, kind: NonCameraProofKind): number =>
  Math.max(0, Math.floor(baseXp * PROOF_STRENGTH_FACTOR[kind]));

const isNonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isIsoDate = (v: unknown): v is string => isNonEmpty(v) && !Number.isNaN(Date.parse(v));
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const err = (error: string): ValidationResult<never> => ({ ok: false, error });

export function validateNonCameraSubmission(input: unknown): ValidationResult<NonCameraSubmission> {
  if (!isObj(input)) return err('submission must be an object');
  const { idempotencyKey, playerId, riftId, proof } = input;
  if (!isNonEmpty(idempotencyKey)) return err('idempotencyKey is required');
  if (!isNonEmpty(playerId)) return err('playerId is required');
  if (!isNonEmpty(riftId)) return err('riftId is required');
  if (!isObj(proof)) return err('proof payload is required');
  const checked = validateProofPayload(proof, playerId);
  return checked.ok ? { ok: true, value: { idempotencyKey, playerId, riftId, proof: checked.value } } : checked;
}

type ProofFields = Record<string, unknown>;

function validateLinkedService(p: ProofFields): ValidationResult<LinkedServiceProof> {
  if (!LINKED_SERVICE_PROVIDERS.includes(p.provider as LinkedServiceProvider)) return err('unsupported linked_service provider');
  if (!isNonEmpty(p.externalEventId)) return err('externalEventId is required');
  if (!isIsoDate(p.occurredAt)) return err('occurredAt must be a valid ISO timestamp');
  if (p.referenceUrl !== undefined && !isNonEmpty(p.referenceUrl)) return err('referenceUrl must be non-empty when set');
  return { ok: true, value: { kind: 'linked_service', provider: p.provider as LinkedServiceProvider, externalEventId: p.externalEventId, occurredAt: p.occurredAt, ...(p.referenceUrl ? { referenceUrl: p.referenceUrl } : {}) } };
}

function validateHousemate(p: ProofFields, playerId: string): ValidationResult<HousemateTapProof> {
  if (!isNonEmpty(p.householdId)) return err('householdId is required');
  if (!isNonEmpty(p.confirmerId)) return err('confirmerId is required');
  if (p.confirmerId === playerId) return err('confirmerId must differ from playerId');
  if (!isIsoDate(p.tappedAt)) return err('tappedAt must be a valid ISO timestamp');
  if (p.note !== undefined && typeof p.note !== 'string') return err('note must be a string');
  return { ok: true, value: { kind: 'housemate', householdId: p.householdId, confirmerId: p.confirmerId, tappedAt: p.tappedAt, ...(p.note !== undefined ? { note: p.note } : {}) } };
}

const isIntegerAtLeast = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;
const isPositiveFinite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

function validateRecall(p: ProofFields): ValidationResult<SpokenRecallProof> {
  if (!isNonEmpty(p.audioRef)) return err('audioRef is required');
  if (!isNonEmpty(p.transcript)) return err('transcript is required');
  if (!isIntegerAtLeast(p.promptsAnswered, MIN_RECALL_PROMPTS)) return err(`promptsAnswered must be an integer >= ${MIN_RECALL_PROMPTS}`);
  if (!isPositiveFinite(p.durationSeconds)) return err('durationSeconds must be > 0');
  return { ok: true, value: { kind: 'recall', audioRef: p.audioRef, transcript: p.transcript, promptsAnswered: p.promptsAnswered, durationSeconds: p.durationSeconds } };
}

function validateProofPayload(p: ProofFields, playerId: string): ValidationResult<NonCameraProofInput> {
  if (p.kind === 'linked_service') return validateLinkedService(p);
  if (p.kind === 'housemate') return validateHousemate(p, playerId);
  if (p.kind === 'recall') return validateRecall(p);
  return err('unsupported non-camera proof kind');
}
