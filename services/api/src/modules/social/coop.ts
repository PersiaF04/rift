import { randomUUID } from 'node:crypto';
import type { Isolation } from '../../db/ports.ts';

/** Named isolation level for co-op contribution and completion races (DDIA 8, E10.R3). */
export const COOP_CONTRIBUTION_ISOLATION: Isolation = 'SERIALIZABLE';

export type CoopRift = { id: string; householdId: string; title: string; targetUnits: number; totalXp: number; status: 'open' | 'completed'; idempotencyKey: string; completedAt: string | null };
export type CoopContribution = { id: string; riftId: string; playerId: string; units: number; idempotencyKey: string; recordedAt: string };
export type ContributionShare = { playerId: string; units: number; sharePct: number; xpAwarded: number };
export type CoopOutboxEvent = { type: 'coop.completed'; payload: { riftId: string; householdId: string; shares: ContributionShare[]; completedAt: string; isolation: Isolation } };
export type CreateCoopRiftInput = Pick<CoopRift, 'householdId' | 'title' | 'targetUnits' | 'totalXp' | 'idempotencyKey'>;
export type RecordContributionInput = Pick<CoopContribution, 'riftId' | 'playerId' | 'units' | 'idempotencyKey'>;
export type ContributionResult = { rift: CoopRift; shares: ContributionShare[]; completedNow: boolean; deduped: boolean; isolation: Isolation };
export type CoopDeps = { store: CoopStore; now: () => number; id?: () => string };

export interface CoopTx {
  lockRift(riftId: string): Promise<CoopRift | null>;
  findContributionByKey(idempotencyKey: string): Promise<CoopContribution | null>;
  listContributions(riftId: string): Promise<CoopContribution[]>;
  insertContribution(contribution: CoopContribution): Promise<void>;
  completeRift(riftId: string, shares: ContributionShare[], completedAt: string): Promise<CoopRift>;
  enqueueOutbox(event: CoopOutboxEvent): Promise<void>;
}
export interface CoopStore {
  create(rift: CoopRift): Promise<CoopRift>;
  tx<T>(isolation: Isolation, fn: (tx: CoopTx) => Promise<T>): Promise<T>;
}

const assertInt = (n: number, min: number, name: string) => {
  if (!Number.isInteger(n) || n < min) throw new Error(`${name} must be an integer >= ${min}`);
};

function allocatePool(entries: ReadonlyArray<[string, number]>, totalUnits: number, pool: number): Map<string, number> {
  const parts = entries.map(([playerId, units]) => ({
    playerId, units, floor: Math.floor((units * pool) / totalUnits), rem: (units * pool) % totalUnits,
  }));
  let left = pool - parts.reduce((s, p) => s + p.floor, 0);
  const ordered = [...parts].sort((a, b) => b.rem - a.rem || b.units - a.units || a.playerId.localeCompare(b.playerId));
  return new Map(ordered.map((p) => [p.playerId, p.floor + (left-- > 0 ? 1 : 0)]));
}

/** Pure rule: aggregates per player; sharePct always sums to 100 and xpAwarded to totalXp. */
export function computeShares(contributions: ReadonlyArray<{ playerId: string; units: number }>, totalXp: number): ContributionShare[] {
  assertInt(totalXp, 0, 'totalXp');
  const totals = new Map<string, number>();
  for (const c of contributions) {
    if (!c.playerId) throw new Error('playerId is required');
    assertInt(c.units, 1, 'units');
    totals.set(c.playerId, (totals.get(c.playerId) ?? 0) + c.units);
  }
  if (totals.size === 0) return [];
  const entries = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const totalUnits = entries.reduce((s, [, u]) => s + u, 0);
  const pcts = allocatePool(entries, totalUnits, 100);
  const xps = allocatePool(entries, totalUnits, totalXp);
  return entries.map(([playerId, units]) => ({ playerId, units, sharePct: pcts.get(playerId)!, xpAwarded: xps.get(playerId)! }));
}

export async function createCoopRift(deps: CoopDeps, input: CreateCoopRiftInput): Promise<CoopRift> {
  if (!input.householdId || !input.title || !input.idempotencyKey) throw new Error('householdId, title and idempotencyKey are required');
  assertInt(input.targetUnits, 1, 'targetUnits');
  assertInt(input.totalXp, 0, 'totalXp');
  return deps.store.create({ ...input, id: (deps.id ?? randomUUID)(), status: 'open', completedAt: null });
}

/** Records an async contribution at SERIALIZABLE and settles shares + outbox on completion. */
export function recordContribution(deps: CoopDeps, input: RecordContributionInput): Promise<ContributionResult> {
  if (!input.riftId || !input.playerId || !input.idempotencyKey) throw new Error('riftId, playerId and idempotencyKey are required');
  assertInt(input.units, 1, 'units');
  return deps.store.tx(COOP_CONTRIBUTION_ISOLATION, async (tx) => {
    const rift = await tx.lockRift(input.riftId);
    if (!rift) throw new Error(`coop rift not found: ${input.riftId}`);
    const dup = await tx.findContributionByKey(input.idempotencyKey);
    if (dup) {
      if (dup.riftId !== input.riftId || dup.playerId !== input.playerId || dup.units !== input.units) throw new Error('idempotency key conflict');
      return { rift, shares: computeShares(await tx.listContributions(rift.id), rift.totalXp), completedNow: false, deduped: true, isolation: COOP_CONTRIBUTION_ISOLATION };
    }
    if (rift.status === 'completed') throw new Error('coop rift already completed');
    const recordedAt = new Date(deps.now()).toISOString();
    await tx.insertContribution({ ...input, id: (deps.id ?? randomUUID)(), recordedAt });
    const all = await tx.listContributions(rift.id);
    const shares = computeShares(all, rift.totalXp);
    if (all.reduce((s, c) => s + c.units, 0) < rift.targetUnits) {
      return { rift, shares, completedNow: false, deduped: false, isolation: COOP_CONTRIBUTION_ISOLATION };
    }
    const completed = await tx.completeRift(rift.id, shares, recordedAt);
    await tx.enqueueOutbox({ type: 'coop.completed', payload: { riftId: rift.id, householdId: rift.householdId, shares, completedAt: recordedAt, isolation: COOP_CONTRIBUTION_ISOLATION } });
    return { rift: completed, shares, completedNow: true, deduped: false, isolation: COOP_CONTRIBUTION_ISOLATION };
  });
}
