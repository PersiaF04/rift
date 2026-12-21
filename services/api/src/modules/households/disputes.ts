import { randomUUID } from 'node:crypto';
import type { HouseholdMember } from './spot-checks.ts';
import type { DisputeOutcome, DisputeStore } from './dispute-store.ts';

export type DisputeDeps = { store: DisputeStore; now: () => number; newId?: () => string };

export async function raiseDispute(
  deps: DisputeDeps,
  input: {
    householdId: string; proofId: string; spotCheckId?: string; actorId: string; members: HouseholdMember[];
    reason: string; evidence?: { kind: 'photo' | 'note' | 'link'; ref: string }[]; idempotencyKey: string;
  },
) {
  if (!input.members.some((m) => m.playerId === input.actorId)) return { ok: false as const, reason: 'forbidden' as const };
  const at = new Date(deps.now()).toISOString();
  const res = await deps.store.create({
    id: (deps.newId ?? randomUUID)(), householdId: input.householdId, proofId: input.proofId,
    spotCheckId: input.spotCheckId ?? null, raisedBy: input.actorId, reason: input.reason,
    status: 'open', resolutionKind: null, resolvedBy: null, votes: {}, createdAt: at, resolvedAt: null,
    evidence: (input.evidence ?? []).map((e) => Object.freeze({ ...e, addedBy: input.actorId, at })),
  }, input.idempotencyKey);
  return { ok: true as const, ...res };
}

export async function addDisputeEvidence(
  deps: DisputeDeps,
  input: { disputeId: string; householdId: string; actorId: string; members: HouseholdMember[]; kind: 'photo' | 'note' | 'link'; ref: string },
) {
  if (!input.members.some((m) => m.playerId === input.actorId)) return { ok: false as const, reason: 'forbidden' as const };
  return deps.store.addEvidence({
    disputeId: input.disputeId, householdId: input.householdId,
    item: Object.freeze({ kind: input.kind, ref: input.ref, addedBy: input.actorId, at: new Date(deps.now()).toISOString() }),
  });
}

export async function voteOnDispute(
  deps: DisputeDeps,
  input: { disputeId: string; householdId: string; actorId: string; members: HouseholdMember[]; vote: DisputeOutcome },
) {
  if (!input.members.some((m) => m.playerId === input.actorId)) return { ok: false as const, reason: 'forbidden' as const };
  return deps.store.castVote({
    disputeId: input.disputeId, householdId: input.householdId, voterId: input.actorId,
    vote: input.vote, majorityNeeded: Math.floor(input.members.length / 2) + 1, now: new Date(deps.now()).toISOString(),
  });
}

export async function decideDisputeAsLead(
  deps: DisputeDeps,
  input: { disputeId: string; householdId: string; actorId: string; members: HouseholdMember[]; outcome: DisputeOutcome; note: string },
) {
  const actor = input.members.find((m) => m.playerId === input.actorId);
  if (!actor || actor.role !== 'lead') return { ok: false as const, reason: 'forbidden' as const };
  return deps.store.resolveByLead({
    disputeId: input.disputeId, householdId: input.householdId, leadId: input.actorId,
    outcome: input.outcome, note: input.note, now: new Date(deps.now()).toISOString(),
  });
}

export const getDisputeLog = (deps: DisputeDeps, disputeId: string) => deps.store.getLog(disputeId);
