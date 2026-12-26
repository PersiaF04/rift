import { randomUUID } from 'node:crypto';
import { xpFor } from '@rift/rules';
import type { Effort, TaskType } from '@rift/rules';

export type AppealRoute = 'housemate' | 'council';
export type AppealOutcome = 'upheld' | 'overturned';
export type AppealStatus = 'open' | AppealOutcome;
export type AppealProof = { proofId: string; playerId: string; status: 'rejected' | 'approved' | 'pending_verification'; taskType: TaskType; effort: Effort; householdId?: string };
export type AppealRecord = {
  appealId: string; proofId: string; playerId: string; idempotencyKey: string; route: AppealRoute; householdId?: string | undefined;
  taskType: TaskType; effort: Effort; status: AppealStatus; createdAt: number;
  decidedAt?: number; decidedBy?: string; deciderKind?: AppealRoute; reason?: string; xpAwarded: number;
};
export type XpAward = { appealId: string; proofId: string; playerId: string; xp: number; awardedAt: number };
export type QueueFilter = { route: AppealRoute; householdId?: string; excludePlayerId?: string };
export type RaiseResult = { ok: true; appeal: AppealRecord; created: boolean } | { ok: false; error: 'invalid_key' | 'not_owner' | 'not_rejected' | 'missing_household' | 'idempotency_conflict' };
export type DecideResult = { ok: true; appeal: AppealRecord; xpAward: XpAward | null } | { ok: false; error: 'not_found' | 'already_decided' | 'route_mismatch' | 'self_decision' | 'missing_reason' | 'missing_decider' };
export type AppealExplanation = { appealId: string; proofId: string; status: AppealStatus; route: AppealRoute; reason: string | null; deciderKind: AppealRoute | null; xpAwarded: number; summary: string };

/** Pure state machine: open -> upheld | overturned; terminal states never transition. */
export const canTransition = (from: AppealStatus, to: AppealStatus): boolean => from === 'open' && (to === 'upheld' || to === 'overturned');

type DecideError = Extract<DecideResult, { ok: false }>['error'];

/** Shared store guard: only an open appeal, decided on its own route, and never by the appellant housemate. */
export function decisionError(a: AppealRecord, d: { outcome: AppealOutcome; deciderId: string; deciderKind: AppealRoute }): DecideError | null {
  if (!canTransition(a.status, d.outcome)) return 'already_decided';
  if (a.route !== d.deciderKind) return 'route_mismatch';
  return d.deciderKind === 'housemate' && d.deciderId === a.playerId ? 'self_decision' : null;
}

export interface AppealStore {
  createOrGet(rec: AppealRecord): Promise<RaiseResult>;
  listOpen(filter: QueueFilter): Promise<AppealRecord[]>;
  decide(input: { appealId: string; outcome: AppealOutcome; deciderId: string; deciderKind: AppealRoute; reason: string; now: number }): Promise<DecideResult>;
  get(appealId: string): Promise<AppealRecord | null>;
  /** The player's own appeals, newest change first (decided, else raised), for the app's appeals list. */
  listForPlayer(playerId: string): Promise<AppealRecord[]>;
  listAwards(): Promise<XpAward[]>;
}

/** When an appeal last changed: its decision, else when it was raised. */
export const appealUpdatedAt = (a: AppealRecord): number => a.decidedAt ?? a.createdAt;

export function createMemoryAppealStore(): AppealStore {
  const byId = new Map<string, AppealRecord>(), byProof = new Map<string, string>(), byKey = new Map<string, string>();
  const awardsByAppeal = new Map<string, XpAward>(), awardsByProof = new Set<string>();
  return {
    async createOrGet(rec) {
      const keyHit = byKey.get(rec.idempotencyKey);
      if (keyHit) {
        const existing = byId.get(keyHit)!;
        return existing.proofId === rec.proofId && existing.playerId === rec.playerId ? { ok: true, appeal: { ...existing }, created: false } : { ok: false, error: 'idempotency_conflict' };
      }
      const proofHit = byProof.get(rec.proofId);
      if (proofHit) return { ok: true, appeal: { ...byId.get(proofHit)! }, created: false };
      const copy = { ...rec };
      byId.set(copy.appealId, copy); byProof.set(copy.proofId, copy.appealId); byKey.set(copy.idempotencyKey, copy.appealId);
      return { ok: true, appeal: { ...copy }, created: true };
    },
    async listOpen(filter) {
      return [...byId.values()]
        .filter((a) => a.status === 'open' && a.route === filter.route && (filter.route !== 'housemate' || a.householdId === filter.householdId) && a.playerId !== filter.excludePlayerId)
        .sort((a, b) => a.createdAt - b.createdAt || a.appealId.localeCompare(b.appealId))
        .map((a) => ({ ...a }));
    },
    async decide({ appealId, outcome, deciderId, deciderKind, reason, now }) {
      const a = byId.get(appealId);
      if (!a) return { ok: false, error: 'not_found' };
      const error = decisionError(a, { outcome, deciderId, deciderKind });
      if (error) return { ok: false, error };
      let xpAward: XpAward | null = null;
      if (outcome === 'overturned' && !awardsByAppeal.has(a.appealId) && !awardsByProof.has(a.proofId)) {
        xpAward = { appealId: a.appealId, proofId: a.proofId, playerId: a.playerId, xp: xpFor(a.taskType, a.effort), awardedAt: now };
        awardsByAppeal.set(a.appealId, xpAward); awardsByProof.add(a.proofId);
      }
      Object.assign(a, { status: outcome, decidedAt: now, decidedBy: deciderId, deciderKind, reason, xpAwarded: xpAward?.xp ?? 0 });
      return { ok: true, appeal: { ...a }, xpAward: xpAward ? { ...xpAward } : null };
    },
    async get(appealId) { const a = byId.get(appealId); return a ? { ...a } : null; },
    async listForPlayer(playerId) {
      return [...byId.values()].filter((a) => a.playerId === playerId)
        .sort((a, b) => appealUpdatedAt(b) - appealUpdatedAt(a) || a.appealId.localeCompare(b.appealId))
        .map((a) => ({ ...a }));
    },
    async listAwards() { return [...awardsByAppeal.values()].map((w) => ({ ...w })); },
  };
}

export type AppealDeps = { store: AppealStore; now: () => number; id?: () => string };

export async function raiseAppeal(deps: AppealDeps, input: { proof: AppealProof; playerId: string; idempotencyKey: string; route: AppealRoute }): Promise<RaiseResult> {
  if (!input.idempotencyKey.trim()) return { ok: false, error: 'invalid_key' };
  if (input.proof.playerId !== input.playerId) return { ok: false, error: 'not_owner' };
  if (input.proof.status !== 'rejected') return { ok: false, error: 'not_rejected' };
  if (input.route === 'housemate' && !input.proof.householdId) return { ok: false, error: 'missing_household' };
  return deps.store.createOrGet({
    appealId: (deps.id ?? randomUUID)(), proofId: input.proof.proofId, playerId: input.playerId, idempotencyKey: input.idempotencyKey,
    route: input.route, householdId: input.proof.householdId, taskType: input.proof.taskType, effort: input.proof.effort,
    status: 'open', createdAt: deps.now(), xpAwarded: 0,
  });
}

export const queueAppeals = (deps: Pick<AppealDeps, 'store'>, filter: QueueFilter): Promise<AppealRecord[]> => deps.store.listOpen(filter);

export async function decideAppeal(deps: AppealDeps, input: { appealId: string; outcome: AppealOutcome; deciderId: string; deciderKind: AppealRoute; reason: string }): Promise<DecideResult> {
  if (!input.deciderId.trim()) return { ok: false, error: 'missing_decider' };
  const reason = input.reason.trim();
  if (!reason) return { ok: false, error: 'missing_reason' };
  return deps.store.decide({ ...input, reason, now: deps.now() });
}

export async function explainAppeal(deps: Pick<AppealDeps, 'store'>, appealId: string): Promise<AppealExplanation | null> {
  const a = await deps.store.get(appealId);
  if (!a) return null;
  const by = a.deciderKind === 'council' ? 'the model council' : 'a housemate';
  const summary = a.status === 'open'
    ? (a.route === 'council' ? 'Waiting for the model council.' : 'Waiting in the household appeal queue.')
    : a.status === 'upheld' ? `Rejection upheld by ${by}: ${a.reason}` : `Rejection overturned by ${by} (+${a.xpAwarded} XP): ${a.reason}`;
  return { appealId: a.appealId, proofId: a.proofId, status: a.status, route: a.route, reason: a.reason ?? null, deciderKind: a.deciderKind ?? null, xpAwarded: a.xpAwarded, summary };
}
