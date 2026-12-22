import { createHash, randomUUID } from 'node:crypto';
import { strengthFactorFor, validateNonCameraSubmission } from './kinds.ts';
import type { NonCameraProofInput, NonCameraProofReceipt } from './kinds.ts';

export type ProofIntakeRecord = {
  receipt: NonCameraProofReceipt;
  playerId: string;
  riftId: string;
  idempotencyKey: string;
  payloadHash: string;
  proof: NonCameraProofInput;
  createdAt: number;
};

export type InsertOutcome =
  | { outcome: 'created'; record: ProofIntakeRecord }
  | { outcome: 'duplicate'; existing: ProofIntakeRecord }
  | { outcome: 'conflict'; reason: 'idempotency_key_payload_mismatch' | 'external_event_replayed' };

/** Port. SQL enforces UNIQUE (player_id, idempotency_key) and UNIQUE (provider, external_event_id) in one transaction. */
export interface NonCameraProofIntakeStore {
  insertIfAbsent(record: ProofIntakeRecord): Promise<InsertOutcome>;
}

const idemKey = (playerId: string, key: string) => `${playerId}\0${key}`;
const extKey = (p: NonCameraProofInput) => (p.kind === 'linked_service' ? `${p.provider}\0${p.externalEventId}` : null);

export function createMemoryProofIntakeStore(): NonCameraProofIntakeStore {
  const byIdem = new Map<string, ProofIntakeRecord>();
  const byExt = new Set<string>();
  return {
    async insertIfAbsent(record) {
      const k = idemKey(record.playerId, record.idempotencyKey);
      const existing = byIdem.get(k);
      if (existing) {
        return existing.payloadHash === record.payloadHash
          ? { outcome: 'duplicate', existing }
          : { outcome: 'conflict', reason: 'idempotency_key_payload_mismatch' };
      }
      const ek = extKey(record.proof);
      if (ek && byExt.has(ek)) return { outcome: 'conflict', reason: 'external_event_replayed' };
      byIdem.set(k, record);
      if (ek) byExt.add(ek);
      return { outcome: 'created', record };
    },
  };
}

export type IntakeDeps = { store: NonCameraProofIntakeStore; now: () => number; id?: () => string };

export type IntakeResult =
  | { ok: true; receipt: NonCameraProofReceipt; replayed: boolean }
  | { ok: false; code: 'invalid' | 'conflict'; message: string };

/** Validates and persists a non-camera proof submission idempotently (no external/AI calls inside the write). */
export async function submitNonCameraProof(deps: IntakeDeps, raw: unknown): Promise<IntakeResult> {
  const checked = validateNonCameraSubmission(raw);
  if (!checked.ok) return { ok: false, code: 'invalid', message: checked.error };

  const { idempotencyKey, playerId, riftId, proof } = checked.value;
  const payloadHash = createHash('sha256').update(JSON.stringify({ riftId, proof })).digest('hex');
  const proofId = (deps.id ?? (() => `prf_${randomUUID()}`))();
  const receipt: NonCameraProofReceipt = {
    proofId,
    kind: proof.kind,
    status: 'pending_verification',
    strengthFactor: strengthFactorFor(proof.kind),
  };

  const res = await deps.store.insertIfAbsent({
    receipt,
    playerId,
    riftId,
    idempotencyKey,
    payloadHash,
    proof,
    createdAt: deps.now(),
  });
  if (res.outcome === 'created') return { ok: true, receipt: res.record.receipt, replayed: false };
  if (res.outcome === 'duplicate') return { ok: true, receipt: res.existing.receipt, replayed: true };
  return { ok: false, code: 'conflict', message: res.reason };
}
