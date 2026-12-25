import type { Isolation } from '../../db/ports.ts';

export const DISPUTE_ISOLATION: Isolation = 'SERIALIZABLE';
export type DisputeVerdict = 'upheld' | 'overturned';
export type DisputeStatus = 'open' | DisputeVerdict;
export type ResolutionMode = 'vote' | 'lead';
export type DisputeEventType = 'raised' | 'evidence_added' | 'vote_cast' | 'resolved';
export type HouseholdRole = 'lead' | 'member';

export type Dispute = {
  id: string; householdId: string; proofId: string; spotCheckId: string | null;
  raisedBy: string; reason: string; status: DisputeStatus; resolvedByMode: ResolutionMode | null;
  resolvedBy: string | null; idempotencyKey: string; createdAt: number; resolvedAt: number | null;
};
export type DisputeEvidence = {
  id: string; disputeId: string; authorId: string; body: string;
  attachmentRef: string | null; idempotencyKey: string; createdAt: number;
};
export type DisputeLogEntry = Readonly<{
  seq: number; disputeId: string; eventType: DisputeEventType;
  actorId: string; payload: Readonly<Record<string, unknown>>; createdAt: number;
}>;

export type EvidenceResult = { ok: true; evidence: DisputeEvidence } | { ok: false; code: 'not_found' | 'closed' | 'forbidden' };
export type VoteResult = { ok: true; dispute: Dispute; resolved: boolean } | { ok: false; code: 'not_found' | 'closed' | 'already_voted' };
export type LeadResult = { ok: true; dispute: Dispute } | { ok: false; code: 'not_found' | 'closed' | 'forbidden' };

/** Append-only dispute log store port: intentionally exposes no updateLog or deleteLog. */
export interface DisputeStore {
  create(d: Dispute): Promise<Dispute>;
  addEvidence(ev: DisputeEvidence): Promise<EvidenceResult>;
  castVote(disputeId: string, voterId: string, verdict: DisputeVerdict, eligibleCount: number, now: number): Promise<VoteResult>;
  resolveByLead(disputeId: string, leadId: string, verdict: DisputeVerdict, note: string | null, key: string, now: number): Promise<LeadResult>;
  listLog(disputeId: string): Promise<readonly DisputeLogEntry[]>;
  /** The household a dispute belongs to, or null if it does not exist. */
  householdOf(disputeId: string): Promise<string | null>;
}

export function createMemoryDisputeStore(): DisputeStore {
  const disputes = new Map<string, Dispute>();
  const byRaiseKey = new Map<string, string>();
  const byEvKey = new Map<string, DisputeEvidence>();
  const byResolveKey = new Map<string, string>();
  const votes = new Map<string, Map<string, DisputeVerdict>>();
  const logs = new Map<string, DisputeLogEntry[]>();
  let seq = 0;

  const append = (disputeId: string, eventType: DisputeEventType, actorId: string, payload: Record<string, unknown>, createdAt: number) => {
    const list = logs.get(disputeId) ?? [];
    list.push(Object.freeze({ seq: ++seq, disputeId, eventType, actorId, payload: Object.freeze({ ...payload }), createdAt }));
    logs.set(disputeId, list);
  };

  return {
    async create(d) {
      const prevId = byRaiseKey.get(d.idempotencyKey);
      if (prevId) return { ...disputes.get(prevId)! };
      const copy = { ...d };
      disputes.set(copy.id, copy); byRaiseKey.set(copy.idempotencyKey, copy.id); votes.set(copy.id, new Map());
      append(copy.id, 'raised', copy.raisedBy, { proofId: copy.proofId, spotCheckId: copy.spotCheckId, reason: copy.reason }, copy.createdAt);
      return { ...copy };
    },
    async addEvidence(ev) {
      const prev = byEvKey.get(ev.idempotencyKey);
      if (prev) return prev.disputeId === ev.disputeId && prev.authorId === ev.authorId ? { ok: true, evidence: { ...prev } } : { ok: false, code: 'forbidden' };
      const d = disputes.get(ev.disputeId);
      if (!d) return { ok: false, code: 'not_found' };
      if (d.status !== 'open') return { ok: false, code: 'closed' };
      const copy = { ...ev };
      byEvKey.set(copy.idempotencyKey, copy);
      append(d.id, 'evidence_added', copy.authorId, { evidenceId: copy.id, body: copy.body, attachmentRef: copy.attachmentRef }, copy.createdAt);
      return { ok: true, evidence: { ...copy } };
    },
    async castVote(disputeId, voterId, verdict, eligibleCount, now) {
      const d = disputes.get(disputeId);
      if (!d) return { ok: false, code: 'not_found' };
      if (d.status !== 'open') return { ok: false, code: 'closed' };
      const vmap = votes.get(disputeId)!;
      if (vmap.has(voterId)) return { ok: false, code: 'already_voted' };
      vmap.set(voterId, verdict);
      append(disputeId, 'vote_cast', voterId, { verdict }, now);
      let tally = 0;
      for (const v of vmap.values()) if (v === verdict) tally++;
      const resolved = eligibleCount > 0 && tally > Math.floor(eligibleCount / 2);
      if (resolved) {
        Object.assign(d, { status: verdict, resolvedByMode: 'vote' as const, resolvedBy: null, resolvedAt: now });
        append(disputeId, 'resolved', voterId, { mode: 'vote', verdict, votes: tally, eligible: eligibleCount }, now);
      }
      return { ok: true, dispute: { ...d }, resolved };
    },
    async resolveByLead(disputeId, leadId, verdict, note, key, now) {
      const prevId = byResolveKey.get(key);
      if (prevId) {
        const prev = disputes.get(prevId)!;
        return prev.id === disputeId && prev.resolvedBy === leadId ? { ok: true, dispute: { ...prev } } : { ok: false, code: 'forbidden' };
      }
      const d = disputes.get(disputeId);
      if (!d) return { ok: false, code: 'not_found' };
      if (d.status !== 'open') return { ok: false, code: 'closed' };
      Object.assign(d, { status: verdict, resolvedByMode: 'lead' as const, resolvedBy: leadId, resolvedAt: now });
      byResolveKey.set(key, d.id);
      append(d.id, 'resolved', leadId, { mode: 'lead', verdict, note }, now);
      return { ok: true, dispute: { ...d } };
    },
    async listLog(disputeId) { return Object.freeze([...(logs.get(disputeId) ?? [])]); },
    async householdOf(disputeId) { return disputes.get(disputeId)?.householdId ?? null; },
  };
}
