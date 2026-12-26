import { randomUUID } from 'node:crypto';
import type { Effort, ProofKind, TaskType } from '../../../../../packages/rules/src/types.ts';

export const TASK_TYPES: readonly TaskType[] = ['chore', 'study', 'workout', 'reading', 'coding'];
export const PROOF_KINDS: readonly ProofKind[] = ['camera', 'linked_service', 'housemate', 'recall'];
export const MAX_TITLE_LENGTH = 80;

const BASE_PROOF_KINDS: Record<TaskType, readonly ProofKind[]> = {
  chore: ['housemate'],
  study: ['housemate', 'recall'],
  workout: ['housemate'],
  reading: ['housemate', 'recall'],
  coding: ['housemate', 'linked_service'],
};

const isTaskType = (v: unknown): v is TaskType => typeof v === 'string' && (TASK_TYPES as readonly string[]).includes(v);
const isProofKind = (v: unknown): v is ProofKind => typeof v === 'string' && (PROOF_KINDS as readonly string[]).includes(v);

export interface VerificationGate {
  allowsCamera(taskType: TaskType): boolean;
}

/** Fail-closed gate: only task types explicitly listed have passed the camera verification gate. */
export function createVerificationGate(gatedTypes: Iterable<TaskType> = []): VerificationGate {
  const allowed = new Set<TaskType>();
  for (const t of gatedTypes) if (isTaskType(t)) allowed.add(t);
  return { allowsCamera: (taskType) => allowed.has(taskType) };
}

/** Returns only the proof kinds offered and permitted for `taskType` under `gate`. */
export function allowedProofKinds(taskType: TaskType, gate: VerificationGate): readonly ProofKind[] {
  if (!isTaskType(taskType)) return [];
  const base = BASE_PROOF_KINDS[taskType];
  return gate.allowsCamera(taskType) ? ['camera', ...base] : [...base];
}

export type CustomQuestErrorReason =
  | 'invalid_player_id'
  | 'invalid_title'
  | 'invalid_task_type'
  | 'invalid_effort'
  | 'invalid_proof_kind'
  | 'invalid_idempotency_key'
  | 'camera_not_gated'
  | 'proof_kind_not_allowed';

export type CreateCustomQuestInput = {
  playerId: string;
  title: string;
  taskType: TaskType;
  effort: Effort;
  proofKind: ProofKind;
  idempotencyKey: string;
};
export type CustomQuest = Omit<CreateCustomQuestInput, 'idempotencyKey'> & { id: string; createdAt: string };
export type ValidationResult = { ok: true; value: CreateCustomQuestInput } | { ok: false; reason: CustomQuestErrorReason };
export type CreateCustomQuestResult = { ok: true; quest: CustomQuest } | { ok: false; reason: CustomQuestErrorReason };

const trimmed = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const isEffort = (v: unknown): v is Effort => v === 1 || v === 2 || v === 3;

/** Camera needs the verification gate for this task type; any other kind must be on the allowed list. */
function proofKindError(taskType: TaskType, proofKind: ProofKind, gate: VerificationGate): CustomQuestErrorReason | null {
  if (proofKind === 'camera' && !gate.allowsCamera(taskType)) return 'camera_not_gated';
  return allowedProofKinds(taskType, gate).includes(proofKind) ? null : 'proof_kind_not_allowed';
}

export function validateCustomQuest(input: CreateCustomQuestInput, gate: VerificationGate): ValidationResult {
  const playerId = trimmed(input.playerId);
  if (!playerId) return { ok: false, reason: 'invalid_player_id' };
  const title = trimmed(input.title);
  // Postgres text can't hold U+0000, so a title with one is refused here rather than failing the insert with a 500.
  if (!title || title.length > MAX_TITLE_LENGTH || title.includes('\u0000')) return { ok: false, reason: 'invalid_title' };
  if (!isTaskType(input.taskType)) return { ok: false, reason: 'invalid_task_type' };
  if (!isEffort(input.effort)) return { ok: false, reason: 'invalid_effort' };
  if (!isProofKind(input.proofKind)) return { ok: false, reason: 'invalid_proof_kind' };
  const idempotencyKey = trimmed(input.idempotencyKey);
  if (!idempotencyKey) return { ok: false, reason: 'invalid_idempotency_key' };
  const proofError = proofKindError(input.taskType, input.proofKind, gate);
  if (proofError) return { ok: false, reason: proofError };
  return { ok: true, value: { playerId, title, taskType: input.taskType, effort: input.effort, proofKind: input.proofKind, idempotencyKey } };
}

/** Port. SQL enforces UNIQUE (player_id, idempotency_key) in the same READ COMMITTED transaction as INSERT. */
export interface CustomQuestStore {
  insertIdempotent(idempotencyKey: string, quest: CustomQuest): Promise<CustomQuest>;
  listByPlayer(playerId: string): Promise<readonly CustomQuest[]>;
}

export function createMemoryCustomQuestStore(): CustomQuestStore {
  const byKey = new Map<string, CustomQuest>();
  const rows: CustomQuest[] = [];
  return {
    async insertIdempotent(idempotencyKey, quest) {
      const k = `${quest.playerId}\0${idempotencyKey}`;
      const existing = byKey.get(k);
      if (existing) return { ...existing };
      const saved = { ...quest };
      byKey.set(k, saved);
      rows.push(saved);
      return { ...saved };
    },
    async listByPlayer(playerId) {
      return rows.filter((q) => q.playerId === playerId).map((q) => ({ ...q }));
    },
  };
}

export type CustomQuestDeps = { store: CustomQuestStore; gate: VerificationGate; now: () => number; id?: () => string };

export async function createCustomQuest(deps: CustomQuestDeps, input: CreateCustomQuestInput): Promise<CreateCustomQuestResult> {
  const v = validateCustomQuest(input, deps.gate);
  if (!v.ok) return v;
  const { idempotencyKey, ...fields } = v.value;
  const quest = await deps.store.insertIdempotent(idempotencyKey, {
    ...fields,
    id: (deps.id ?? randomUUID)(),
    createdAt: new Date(deps.now()).toISOString(),
  });
  return { ok: true, quest };
}
