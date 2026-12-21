import { assertPosInt, computeShares } from './coop-shares.ts';
import type { CoopContribution, CoopRift, CoopSettlement, CoopShare } from './coop-shares.ts';

export type ContributeResult =
  | { ok: true; contribution: CoopContribution; deduplicated: boolean }
  | { ok: false; reason: 'not_found' | 'already_settled' };

export type SettleResult =
  | { ok: true; settlement: CoopSettlement }
  | { ok: false; reason: 'not_found' | 'no_contributions' | 'already_settled'; settlement?: CoopSettlement };

export interface CoopStore {
  create(rift: CoopRift): Promise<void>;
  contribute(c: CoopContribution): Promise<ContributeResult>;
  settle(riftId: string, settledAt: string): Promise<SettleResult>;
  get(riftId: string): Promise<{ rift: CoopRift; contributions: CoopContribution[]; shares: CoopShare[] } | null>;
}

type Row = { rift: CoopRift; byKey: Map<string, CoopContribution>; shares: CoopShare[] };

/** In-memory store serialising per-rift mutations to mirror SERIALIZABLE / SELECT ... FOR UPDATE. */
export function createMemoryCoopStore(opts?: { onLock?: () => Promise<void> }): CoopStore {
  const rows = new Map<string, Row>();
  const locks = new Map<string, Promise<void>>();
  const withLock = async <T>(id: string, fn: () => Promise<T>): Promise<T> => {
    const prev = locks.get(id) ?? Promise.resolve();
    let release!: () => void;
    locks.set(id, new Promise<void>((r) => { release = r; }));
    await prev;
    try { await opts?.onLock?.(); return await fn(); } finally { release(); }
  };
  return {
    async create(rift) {
      if (rows.has(rift.id)) throw new Error('unique violation: coop_rifts');
      rows.set(rift.id, { rift: { ...rift }, byKey: new Map(), shares: [] });
    },
    contribute: (c) => withLock(c.riftId, async () => {
      const row = rows.get(c.riftId);
      if (!row) return { ok: false, reason: 'not_found' };
      const existing = row.byKey.get(c.idempotencyKey);
      if (existing) return { ok: true, contribution: { ...existing }, deduplicated: true };
      if (row.rift.status === 'settled') return { ok: false, reason: 'already_settled' };
      row.byKey.set(c.idempotencyKey, { ...c });
      return { ok: true, contribution: { ...c }, deduplicated: false };
    }),
    settle: (riftId, settledAt) => withLock(riftId, async () => {
      const row = rows.get(riftId);
      if (!row) return { ok: false, reason: 'not_found' };
      if (row.rift.status === 'settled') {
        const settlement: CoopSettlement = {
          riftId, status: 'settled', settledAt: row.rift.settledAt!, shares: row.shares.map((s) => ({ ...s })),
        };
        return { ok: false, reason: 'already_settled', settlement };
      }
      const list = [...row.byKey.values()];
      if (list.length === 0) return { ok: false, reason: 'no_contributions' };
      row.shares = computeShares(list, row.rift.totalXp);
      row.rift.status = 'settled';
      row.rift.settledAt = settledAt;
      return { ok: true, settlement: { riftId, status: 'settled', settledAt, shares: row.shares.map((s) => ({ ...s })) } };
    }),
    async get(riftId) {
      const row = rows.get(riftId);
      return row
        ? { rift: { ...row.rift }, contributions: [...row.byKey.values()], shares: row.shares.map((s) => ({ ...s })) }
        : null;
    },
  };
}

export type CoopDeps = { store: CoopStore; now: () => Date };

export async function openCoopRift(
  deps: CoopDeps,
  input: { id: string; householdId: string; title: string; totalXp: number },
): Promise<CoopRift> {
  assertPosInt(input.totalXp, 'totalXp');
  const rift: CoopRift = { ...input, status: 'open', createdAt: deps.now().toISOString(), settledAt: null };
  await deps.store.create(rift);
  return rift;
}

export async function recordContribution(
  deps: CoopDeps,
  input: { riftId: string; idempotencyKey: string; playerId: string; units: number },
): Promise<ContributeResult> {
  assertPosInt(input.units, 'units');
  return deps.store.contribute({ ...input, at: deps.now().toISOString() });
}

export function settleCoopRift(deps: CoopDeps, riftId: string): Promise<SettleResult> {
  return deps.store.settle(riftId, deps.now().toISOString());
}
