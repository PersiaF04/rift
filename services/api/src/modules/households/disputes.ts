import { randomUUID } from 'node:crypto';
import type {
  Dispute, DisputeLogEntry, DisputeStore, DisputeVerdict,
  EvidenceResult, HouseholdRole, LeadResult, VoteResult,
} from './dispute-store.ts';

export type DisputeDeps = { store: DisputeStore; now: () => number; newId?: () => string };

/**
 * `memberIds` and `actorRole` describe the caller's household (`householdId`). Fail closed when the
 * dispute lives in another household, so one household's lead or members can never act on it (IDOR).
 */
const inOtherHousehold = async (deps: DisputeDeps, disputeId: string, householdId: string): Promise<boolean> => {
  const owner = await deps.store.householdOf(disputeId);
  return owner !== null && owner !== householdId;
};

export async function raiseDispute(deps: DisputeDeps, input: {
  householdId: string; proofId: string; spotCheckId?: string | null; raisedBy: string;
  memberIds: readonly string[]; reason: string; idempotencyKey: string;
}): Promise<{ ok: true; dispute: Dispute } | { ok: false; code: 'forbidden' }> {
  if (!input.idempotencyKey || !input.reason.trim()) throw new Error('idempotencyKey and reason are required');
  if (!input.memberIds.includes(input.raisedBy)) return { ok: false, code: 'forbidden' };
  const dispute = await deps.store.create({
    id: (deps.newId ?? randomUUID)(), householdId: input.householdId, proofId: input.proofId,
    spotCheckId: input.spotCheckId ?? null, raisedBy: input.raisedBy, reason: input.reason.trim(),
    status: 'open', resolvedByMode: null, resolvedBy: null, idempotencyKey: input.idempotencyKey,
    createdAt: deps.now(), resolvedAt: null,
  });
  return { ok: true, dispute };
}

export async function addDisputeEvidence(deps: DisputeDeps, input: {
  householdId: string; disputeId: string; authorId: string; memberIds: readonly string[]; body: string;
  attachmentRef?: string | null; idempotencyKey: string;
}): Promise<EvidenceResult> {
  if (!input.idempotencyKey || !input.body.trim()) throw new Error('idempotencyKey and body are required');
  if (!input.memberIds.includes(input.authorId)) return { ok: false, code: 'forbidden' };
  if (await inOtherHousehold(deps, input.disputeId, input.householdId)) return { ok: false, code: 'forbidden' };
  return deps.store.addEvidence({
    id: (deps.newId ?? randomUUID)(), disputeId: input.disputeId, authorId: input.authorId,
    body: input.body.trim(), attachmentRef: input.attachmentRef ?? null, idempotencyKey: input.idempotencyKey, createdAt: deps.now(),
  });
}

export async function voteOnDispute(deps: DisputeDeps, input: {
  householdId: string; disputeId: string; voterId: string; memberIds: readonly string[]; verdict: DisputeVerdict;
}): Promise<VoteResult | { ok: false; code: 'forbidden' }> {
  const unique = [...new Set(input.memberIds)];
  if (!unique.includes(input.voterId)) return { ok: false, code: 'forbidden' };
  if (await inOtherHousehold(deps, input.disputeId, input.householdId)) return { ok: false, code: 'forbidden' };
  return deps.store.castVote(input.disputeId, input.voterId, input.verdict, unique.length, deps.now());
}

export async function resolveDisputeAsLead(deps: DisputeDeps, input: {
  householdId: string; disputeId: string; actorId: string; actorRole: HouseholdRole; verdict: DisputeVerdict;
  note?: string | null; idempotencyKey: string;
}): Promise<LeadResult> {
  if (!input.idempotencyKey) throw new Error('idempotencyKey is required');
  if (input.actorRole !== 'lead') return { ok: false, code: 'forbidden' };
  if (await inOtherHousehold(deps, input.disputeId, input.householdId)) return { ok: false, code: 'forbidden' };
  return deps.store.resolveByLead(input.disputeId, input.actorId, input.verdict, input.note ?? null, input.idempotencyKey, deps.now());
}

export function getDisputeLog(deps: DisputeDeps, disputeId: string): Promise<readonly DisputeLogEntry[]> {
  return deps.store.listLog(disputeId);
}
