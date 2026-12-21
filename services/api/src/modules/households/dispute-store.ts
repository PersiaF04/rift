export type DisputeOutcome = 'uphold' | 'overturn';
export type DisputeStatus = 'open' | 'upheld' | 'overturned';
export type DisputeEvidence = Readonly<{ kind: 'photo' | 'note' | 'link'; ref: string; addedBy: string; at: string }>;
export type DisputeLogAction = 'raised' | 'evidence_added' | 'voted' | 'resolved';
export type DisputeLogEntry = Readonly<{
  seq: number; disputeId: string; action: DisputeLogAction; actorId: string; detail: Readonly<Record<string, unknown>>; at: string;
}>;
export interface DisputeRecord {
  id: string; householdId: string; proofId: string; spotCheckId: string | null; raisedBy: string; reason: string;
  status: DisputeStatus; resolutionKind: 'vote' | 'lead' | null; resolvedBy: string | null;
  evidence: readonly DisputeEvidence[]; votes: Readonly<Record<string, DisputeOutcome>>;
  createdAt: string; resolvedAt: string | null;
}

/** Port. SQL impl runs vote/lead-decision under SERIALIZABLE / SELECT ... FOR UPDATE; log is append-only. */
export interface DisputeStore {
  create(rec: DisputeRecord, idempotencyKey: string): Promise<{ record: DisputeRecord; replayed: boolean }>;
  addEvidence(input: { disputeId: string; householdId: string; item: DisputeEvidence }): Promise<{ ok: true; record: DisputeRecord } | { ok: false; reason: 'not_found' | 'closed' }>;
  castVote(input: { disputeId: string; householdId: string; voterId: string; vote: DisputeOutcome; majorityNeeded: number; now: string }): Promise<{ ok: true; record: DisputeRecord; resolved: boolean } | { ok: false; reason: 'not_found' | 'closed' | 'already_voted' }>;
  resolveByLead(input: { disputeId: string; householdId: string; leadId: string; outcome: DisputeOutcome; note: string; now: string }): Promise<{ ok: true; record: DisputeRecord } | { ok: false; reason: 'not_found' | 'closed' }>;
  getLog(disputeId: string): Promise<readonly DisputeLogEntry[]>;
}

type InternalRow = Omit<DisputeRecord, 'evidence' | 'votes'> & { evidence: DisputeEvidence[]; votes: Record<string, DisputeOutcome> };

const freezeEntry = (e: DisputeLogEntry): DisputeLogEntry => Object.freeze({ ...e, detail: Object.freeze({ ...e.detail }) });
const clone = (r: InternalRow): DisputeRecord => ({
  ...r, evidence: Object.freeze(r.evidence.map((e) => Object.freeze({ ...e }))), votes: Object.freeze({ ...r.votes }),
});

export function createMemoryDisputeStore(): DisputeStore {
  const byId = new Map<string, InternalRow>();
  const byKey = new Map<string, string>();
  const logs = new Map<string, DisputeLogEntry[]>();
  const append = (disputeId: string, action: DisputeLogAction, actorId: string, detail: Record<string, unknown>, at: string) => {
    const list = logs.get(disputeId) ?? [];
    list.push(freezeEntry({ seq: list.length + 1, disputeId, action, actorId, detail, at }));
    logs.set(disputeId, list);
  };
  return {
    async create(rec, idempotencyKey) {
      const existingId = byKey.get(idempotencyKey);
      if (existingId) return { record: clone(byId.get(existingId)!), replayed: true };
      const evidence = rec.evidence.map((e) => Object.freeze({ ...e }));
      const row: InternalRow = { ...rec, evidence, votes: {} };
      byId.set(rec.id, row);
      byKey.set(idempotencyKey, rec.id);
      append(rec.id, 'raised', rec.raisedBy, { proofId: rec.proofId, reason: rec.reason, evidenceCount: evidence.length }, rec.createdAt);
      return { record: clone(row), replayed: false };
    },
    async addEvidence({ disputeId, householdId, item }) {
      const row = byId.get(disputeId);
      if (!row || row.householdId !== householdId) return { ok: false, reason: 'not_found' };
      if (row.status !== 'open') return { ok: false, reason: 'closed' };
      row.evidence.push(Object.freeze({ ...item }));
      append(disputeId, 'evidence_added', item.addedBy, { kind: item.kind, ref: item.ref }, item.at);
      return { ok: true, record: clone(row) };
    },
    async castVote({ disputeId, householdId, voterId, vote, majorityNeeded, now }) {
      const row = byId.get(disputeId);
      if (!row || row.householdId !== householdId) return { ok: false, reason: 'not_found' };
      if (row.status !== 'open') return { ok: false, reason: 'closed' };
      if (row.votes[voterId]) return { ok: false, reason: 'already_voted' };
      row.votes[voterId] = vote;
      append(disputeId, 'voted', voterId, { vote }, now);
      const count = Object.values(row.votes).filter((v) => v === vote).length;
      let resolved = false;
      if (count >= majorityNeeded) {
        row.status = vote === 'uphold' ? 'upheld' : 'overturned';
        row.resolutionKind = 'vote';
        row.resolvedBy = null;
        row.resolvedAt = now;
        resolved = true;
        append(disputeId, 'resolved', voterId, { by: 'vote', outcome: vote, count }, now);
      }
      return { ok: true, record: clone(row), resolved };
    },
    async resolveByLead({ disputeId, householdId, leadId, outcome, note, now }) {
      const row = byId.get(disputeId);
      if (!row || row.householdId !== householdId) return { ok: false, reason: 'not_found' };
      if (row.status !== 'open') return { ok: false, reason: 'closed' };
      row.status = outcome === 'uphold' ? 'upheld' : 'overturned';
      row.resolutionKind = 'lead';
      row.resolvedBy = leadId;
      row.resolvedAt = now;
      append(disputeId, 'resolved', leadId, { by: 'lead', outcome, note }, now);
      return { ok: true, record: clone(row) };
    },
    async getLog(disputeId) { return Object.freeze([...(logs.get(disputeId) ?? [])]); },
  };
}
