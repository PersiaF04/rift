import { createHash, randomUUID } from 'node:crypto';
import type { Isolation } from '../db/ports.ts';

export const DELETION_CONFIRMATION = 'DELETE MY ACCOUNT';
export const HARD_DELETE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const DELETION_ISOLATION: Isolation = 'SERIALIZABLE';

export type HouseholdState = { id: string; leadId: string; memberIds: string[]; rotaSlots: Record<string, string> };
export type RebalanceResult = { household: HouseholdState; dissolved: boolean; reassignedSlots: number };
export type DeletionRequest = { playerId: string; idempotencyKey: string; status: 'pending' | 'completed'; requestedAt: string; hardDeleteAt: string; completedAt: string | null };
export type DeletionTombstone = { id: string; playerIdHash: string; requestedAt: string; hardDeletedAt: string; householdsRebalanced: number; reassignedSlots: number };
export type DeletionOutboxEvent = { type: 'account.deletion_requested' | 'account.hard_deleted'; payload: Record<string, unknown> };
export type ScheduleResult = { ok: true; request: DeletionRequest } | { ok: false; error: 'confirmation_mismatch' | 'invalid_idempotency_key' | 'idempotency_conflict' | 'already_scheduled' };

export interface DeletionStore {
  scheduleDeletion(req: { playerId: string; idempotencyKey: string; requestedAt: number; hardDeleteAt: number }): Promise<ScheduleResult>;
  hardDeleteDue(now: number, rebalance: typeof rebalanceHousehold): Promise<DeletionTombstone[]>;
}

export const hashPlayerId = (playerId: string): string => createHash('sha256').update(playerId).digest('hex');

function pickLeastLoaded(first: string, remaining: readonly string[], counts: Map<string, number>): string {
  let pick = first;
  for (const id of remaining) if ((counts.get(id) ?? 0) < (counts.get(pick) ?? 0)) pick = id;
  return pick;
}

/** Pure household rebalance on member removal: transfers lead and balances freed rota slots across remaining members. */
export function rebalanceHousehold(household: HouseholdState, removedPlayerId: string): RebalanceResult {
  const remaining = household.memberIds.filter((id) => id !== removedPlayerId);
  const [first] = remaining;
  if (first === undefined) return { household: { id: household.id, leadId: '', memberIds: [], rotaSlots: {} }, dissolved: true, reassignedSlots: 0 };
  const leadId = household.leadId === removedPlayerId ? first : household.leadId;
  const counts = new Map<string, number>(remaining.map((id) => [id, 0]));
  const nextSlots: Record<string, string> = {};
  const freed: string[] = [];
  for (const [slot, owner] of Object.entries(household.rotaSlots).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (owner === removedPlayerId || !counts.has(owner)) freed.push(slot);
    else { nextSlots[slot] = owner; counts.set(owner, (counts.get(owner) ?? 0) + 1); }
  }
  for (const slot of freed) {
    const pick = pickLeastLoaded(first, remaining, counts);
    nextSlots[slot] = pick;
    counts.set(pick, (counts.get(pick) ?? 0) + 1);
  }
  return { household: { id: household.id, leadId, memberIds: remaining, rotaSlots: nextSlots }, dissolved: false, reassignedSlots: freed.length };
}

export async function requestAccountDeletion(
  deps: { store: Pick<DeletionStore, 'scheduleDeletion'>; now: () => number },
  input: { playerId: string; confirmation: string; idempotencyKey: string },
): Promise<ScheduleResult> {
  if (input.confirmation !== DELETION_CONFIRMATION) return { ok: false, error: 'confirmation_mismatch' };
  if (!input.idempotencyKey.trim()) return { ok: false, error: 'invalid_idempotency_key' };
  const requestedAt = deps.now();
  return deps.store.scheduleDeletion({ ...input, requestedAt, hardDeleteAt: requestedAt + HARD_DELETE_WINDOW_MS });
}

export const runHardDeleteJob = (deps: { store: DeletionStore; now: () => number }): Promise<DeletionTombstone[]> =>
  deps.store.hardDeleteDue(deps.now(), rebalanceHousehold);

export function createMemoryDeletionStore(seed?: { players?: string[]; households?: HouseholdState[] }) {
  const players = new Set(seed?.players ?? []);
  const households = new Map((seed?.households ?? []).map((h) => [h.id, structuredClone(h)]));
  const requests = new Map<string, DeletionRequest>();
  const byKey = new Map<string, string>();
  const tombstones: DeletionTombstone[] = [];
  const outbox: DeletionOutboxEvent[] = [];
  const isolations: Isolation[] = [];

  const store: DeletionStore = {
    async scheduleDeletion({ playerId, idempotencyKey, requestedAt, hardDeleteAt }) {
      isolations.push(DELETION_ISOLATION);
      const keyOwner = byKey.get(idempotencyKey);
      if (keyOwner) return keyOwner === playerId ? { ok: true, request: { ...requests.get(playerId)! } } : { ok: false, error: 'idempotency_conflict' };
      if (requests.has(playerId)) return { ok: false, error: 'already_scheduled' };
      const req: DeletionRequest = { playerId, idempotencyKey, status: 'pending', requestedAt: new Date(requestedAt).toISOString(), hardDeleteAt: new Date(hardDeleteAt).toISOString(), completedAt: null };
      requests.set(playerId, req);
      byKey.set(idempotencyKey, playerId);
      outbox.push({ type: 'account.deletion_requested', payload: { playerId, hardDeleteAt: req.hardDeleteAt } });
      return { ok: true, request: { ...req } };
    },
    async hardDeleteDue(now, rebalance) {
      isolations.push(DELETION_ISOLATION);
      const created: DeletionTombstone[] = [];
      for (const req of requests.values()) {
        if (req.status !== 'pending' || Date.parse(req.hardDeleteAt) > now) continue;
        let householdsRebalanced = 0, reassignedSlots = 0;
        for (const h of households.values()) {
          if (!h.memberIds.includes(req.playerId)) continue;
          const res = rebalance(h, req.playerId);
          households.set(h.id, res.household);
          householdsRebalanced += 1;
          reassignedSlots += res.reassignedSlots;
        }
        players.delete(req.playerId);
        req.status = 'completed';
        req.completedAt = new Date(now).toISOString();
        const tombstone: DeletionTombstone = { id: randomUUID(), playerIdHash: hashPlayerId(req.playerId), requestedAt: req.requestedAt, hardDeletedAt: req.completedAt, householdsRebalanced, reassignedSlots };
        tombstones.push(tombstone);
        outbox.push({ type: 'account.hard_deleted', payload: { playerId: req.playerId, tombstoneId: tombstone.id, householdsRebalanced, reassignedSlots } });
        created.push(tombstone);
      }
      return created;
    },
  };
  return { store, players, households, tombstones, outbox, isolations };
}
