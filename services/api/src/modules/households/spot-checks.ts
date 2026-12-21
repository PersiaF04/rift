import { randomBytes, randomUUID } from 'node:crypto';
import type { Isolation } from '../../db/ports.ts';

export const DEFAULT_SPOT_CHECK_RATE = 0.2;
export const SPOT_CHECK_ISOLATION: Isolation = 'SERIALIZABLE';

export type SpotCheckDecision = 'confirmed' | 'rejected';
export type SpotCheckStatus = 'pending' | SpotCheckDecision;
export type SpotCheck = {
  id: string; householdId: string; proofId: string; submitterId: string; reviewerId: string;
  status: SpotCheckStatus; note: string | null; sampleIdempotencyKey: string;
  decideIdempotencyKey: string | null; createdAt: number; decidedAt: number | null;
};
export type DecideResult =
  | { ok: true; spotCheck: SpotCheck }
  | { ok: false; code: 'not_found' | 'forbidden' | 'already_decided' };

export interface SpotCheckStore {
  getSampleRate(householdId: string): Promise<number | null>;
  setSampleRate(householdId: string, rate: number, now: number): Promise<void>;
  findExisting(sampleKey: string, proofId: string): Promise<SpotCheck | null>;
  insert(sc: SpotCheck): Promise<SpotCheck>;
  decide(id: string, reviewerId: string, status: SpotCheckDecision, note: string | null, key: string, now: number): Promise<DecideResult>;
}

const cryptoRandom = (): number => randomBytes(4).readUInt32BE(0) / 0x1_0000_0000;

export function assertValidSampleRate(rate: number): void {
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) throw new RangeError(`sampleRate must be in [0, 1], got ${rate}`);
}

export function createMemorySpotCheckStore(): SpotCheckStore {
  const rates = new Map<string, number>();
  const byId = new Map<string, SpotCheck>();
  const byProof = new Map<string, string>();
  const bySampleKey = new Map<string, string>();
  const byDecideKey = new Map<string, string>();
  const getCopy = (id: string | undefined): SpotCheck | null => (id ? { ...byId.get(id)! } : null);

  return {
    async getSampleRate(h) { return rates.get(h) ?? null; },
    async setSampleRate(h, r) { assertValidSampleRate(r); rates.set(h, r); },
    async findExisting(k, p) { return getCopy(bySampleKey.get(k) ?? byProof.get(p)); },
    async insert(sc) {
      const prev = getCopy(bySampleKey.get(sc.sampleIdempotencyKey) ?? byProof.get(sc.proofId));
      if (prev) return prev;
      const copy = { ...sc };
      byId.set(copy.id, copy); byProof.set(copy.proofId, copy.id); bySampleKey.set(copy.sampleIdempotencyKey, copy.id);
      return { ...copy };
    },
    async decide(id, reviewerId, status, note, key, now) {
      const prevId = byDecideKey.get(key);
      if (prevId) {
        const prev = byId.get(prevId)!;
        return prev.id === id && prev.reviewerId === reviewerId ? { ok: true, spotCheck: { ...prev } } : { ok: false, code: 'forbidden' };
      }
      const sc = byId.get(id);
      if (!sc) return { ok: false, code: 'not_found' };
      if (sc.reviewerId !== reviewerId) return { ok: false, code: 'forbidden' };
      if (sc.status !== 'pending') return { ok: false, code: 'already_decided' };
      Object.assign(sc, { status, note, decideIdempotencyKey: key, decidedAt: now });
      byDecideKey.set(key, sc.id);
      return { ok: true, spotCheck: { ...sc } };
    },
  };
}

export type SpotCheckDeps = {
  store: SpotCheckStore; now: () => number; random?: () => number; newId?: () => string; defaultRate?: number;
};

export async function configureSampleRate(deps: SpotCheckDeps, householdId: string, rate: number): Promise<number> {
  assertValidSampleRate(rate);
  await deps.store.setSampleRate(householdId, rate, deps.now());
  return rate;
}

export async function getSampleRate(deps: SpotCheckDeps, householdId: string): Promise<number> {
  const fallback = deps.defaultRate ?? DEFAULT_SPOT_CHECK_RATE;
  assertValidSampleRate(fallback);
  return (await deps.store.getSampleRate(householdId)) ?? fallback;
}

export type SampleInput = {
  householdId: string; proofId: string; submitterId: string; memberIds: readonly string[]; idempotencyKey: string;
};

export async function maybeSampleProof(
  deps: SpotCheckDeps, input: SampleInput,
): Promise<{ sampled: true; spotCheck: SpotCheck } | { sampled: false }> {
  if (!input.idempotencyKey) throw new Error('idempotencyKey is required');
  const existing = await deps.store.findExisting(input.idempotencyKey, input.proofId);
  if (existing) return { sampled: true, spotCheck: existing };
  const rate = await getSampleRate(deps, input.householdId);
  const eligible = [...new Set(input.memberIds)].filter((m) => m !== input.submitterId);
  const rng = deps.random ?? cryptoRandom;
  if (eligible.length === 0 || rate === 0 || rng() >= rate) return { sampled: false };
  const reviewerId = eligible[Math.floor(rng() * eligible.length) % eligible.length];
  const spotCheck = await deps.store.insert({
    id: (deps.newId ?? randomUUID)(), householdId: input.householdId, proofId: input.proofId,
    submitterId: input.submitterId, reviewerId, status: 'pending', note: null,
    sampleIdempotencyKey: input.idempotencyKey, decideIdempotencyKey: null, createdAt: deps.now(), decidedAt: null,
  });
  return { sampled: true, spotCheck };
}

export type DecideInput = {
  spotCheckId: string; reviewerId: string; decision: SpotCheckDecision; note?: string | null; idempotencyKey: string;
};

export function decideSpotCheck(deps: SpotCheckDeps, input: DecideInput): Promise<DecideResult> {
  if (!input.idempotencyKey) throw new Error('idempotencyKey is required');
  return deps.store.decide(input.spotCheckId, input.reviewerId, input.decision, input.note ?? null, input.idempotencyKey, deps.now());
}
