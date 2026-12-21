import { randomUUID } from 'node:crypto';

export type HouseholdRole = 'lead' | 'member';
export type HouseholdMember = { playerId: string; role: HouseholdRole };
export type SpotCheckStatus = 'pending' | 'confirmed' | 'questioned';
export type SpotCheckDecision = 'confirm' | 'question';

export interface SpotCheckRecord {
  id: string; householdId: string; proofId: string; proofOwnerId: string; checkerId: string;
  status: SpotCheckStatus; decidedBy: string | null; createdAt: string; decidedAt: string | null;
}

export type DecideSpotCheckResult =
  | { ok: true; record: SpotCheckRecord; replayed: boolean }
  | { ok: false; reason: 'not_found' | 'forbidden' | 'self_check' | 'already_decided' };

/** Port. SQL impl runs decide under SERIALIZABLE / SELECT ... FOR UPDATE + UNIQUE (idempotency_key). */
export interface SpotCheckStore {
  getSampleRate(householdId: string): Promise<number | null>;
  setSampleRate(householdId: string, rate: number): Promise<void>;
  insertIfAbsent(rec: SpotCheckRecord): Promise<SpotCheckRecord>;
  get(id: string): Promise<SpotCheckRecord | null>;
  decide(input: {
    id: string; householdId: string; actorId: string; decision: SpotCheckDecision; idempotencyKey: string; now: string;
  }): Promise<DecideSpotCheckResult>;
}

export const DEFAULT_SAMPLE_RATE = 0.2;

export function assertSampleRate(rate: number): void {
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) throw new RangeError('sampleRate must be in [0, 1]');
}

export function createMemorySpotCheckStore(): SpotCheckStore {
  const rates = new Map<string, number>();
  const byId = new Map<string, SpotCheckRecord>();
  const byProof = new Map<string, string>();
  const byKey = new Map<string, { id: string; actorId: string; decision: SpotCheckDecision }>();
  return {
    async getSampleRate(hid) { return rates.get(hid) ?? null; },
    async setSampleRate(hid, rate) { assertSampleRate(rate); rates.set(hid, rate); },
    async insertIfAbsent(rec) {
      const existingId = byProof.get(rec.proofId);
      if (existingId) return { ...byId.get(existingId)! };
      byId.set(rec.id, { ...rec });
      byProof.set(rec.proofId, rec.id);
      return { ...rec };
    },
    async get(id) { const r = byId.get(id); return r ? { ...r } : null; },
    async decide({ id, householdId, actorId, decision, idempotencyKey, now }) {
      const prev = byKey.get(idempotencyKey);
      if (prev) {
        if (prev.id !== id || prev.actorId !== actorId || prev.decision !== decision) return { ok: false, reason: 'forbidden' };
        return { ok: true, record: { ...byId.get(prev.id)! }, replayed: true };
      }
      const rec = byId.get(id);
      if (!rec || rec.householdId !== householdId) return { ok: false, reason: 'not_found' };
      if (rec.proofOwnerId === actorId) return { ok: false, reason: 'self_check' };
      if (rec.status !== 'pending') return { ok: false, reason: 'already_decided' };
      rec.status = decision === 'confirm' ? 'confirmed' : 'questioned';
      rec.decidedBy = actorId;
      rec.decidedAt = now;
      byKey.set(idempotencyKey, { id, actorId, decision });
      return { ok: true, record: { ...rec }, replayed: false };
    },
  };
}

export type SpotCheckDeps = { store: SpotCheckStore; now: () => number; random?: () => number; newId?: () => string };

export async function configureSampleRate(
  deps: SpotCheckDeps,
  input: { householdId: string; actorId: string; members: HouseholdMember[]; sampleRate: number },
): Promise<{ ok: true; sampleRate: number } | { ok: false; reason: 'forbidden' }> {
  const actor = input.members.find((m) => m.playerId === input.actorId);
  if (!actor || actor.role !== 'lead') return { ok: false, reason: 'forbidden' };
  assertSampleRate(input.sampleRate);
  await deps.store.setSampleRate(input.householdId, input.sampleRate);
  return { ok: true, sampleRate: input.sampleRate };
}

export async function maybeCreateSpotCheck(
  deps: SpotCheckDeps,
  input: { householdId: string; proofId: string; proofOwnerId: string; members: HouseholdMember[]; sampleRate?: number },
): Promise<SpotCheckRecord | null> {
  const rate = input.sampleRate ?? (await deps.store.getSampleRate(input.householdId)) ?? DEFAULT_SAMPLE_RATE;
  assertSampleRate(rate);
  const eligible = input.members.filter((m) => m.playerId !== input.proofOwnerId);
  if (eligible.length === 0 || rate === 0) return null;
  const rng = deps.random ?? Math.random;
  if (rng() >= rate) return null;
  const pick = Math.min(eligible.length - 1, Math.floor(Math.max(0, rng()) * eligible.length));
  return deps.store.insertIfAbsent({
    id: (deps.newId ?? randomUUID)(), householdId: input.householdId, proofId: input.proofId,
    proofOwnerId: input.proofOwnerId, checkerId: eligible[pick].playerId,
    status: 'pending', decidedBy: null, createdAt: new Date(deps.now()).toISOString(), decidedAt: null,
  });
}

export async function respondSpotCheck(
  deps: SpotCheckDeps,
  input: { id: string; householdId: string; actorId: string; members: HouseholdMember[]; decision: SpotCheckDecision; idempotencyKey: string },
): Promise<DecideSpotCheckResult> {
  if (!input.members.some((m) => m.playerId === input.actorId)) return { ok: false, reason: 'forbidden' };
  return deps.store.decide({
    id: input.id, householdId: input.householdId, actorId: input.actorId,
    decision: input.decision, idempotencyKey: input.idempotencyKey, now: new Date(deps.now()).toISOString(),
  });
}
