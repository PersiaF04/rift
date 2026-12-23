import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDisputeStore } from '../../services/api/src/modules/households/dispute-store.ts';
import {
  addDisputeEvidence, getDisputeLog, raiseDispute, resolveDisputeAsLead, voteOnDispute,
} from '../../services/api/src/modules/households/disputes.ts';

const mk = () => {
  let id = 0; let t = 1_700_000_000_000;
  return { store: createMemoryDisputeStore(), now: () => (t += 1000), newId: () => `d-${++id}` };
};
const members = ['u1', 'u2', 'u3'];

test('raise dispute, attach evidence, and replay idempotently with log entries', async () => {
  const deps = mk();
  assert.deepEqual(await raiseDispute(deps, { householdId: 'h1', proofId: 'p1', raisedBy: 'outsider', memberIds: members, reason: 'bad', idempotencyKey: 'r0' }), { ok: false, code: 'forbidden' });
  const a = await raiseDispute(deps, { householdId: 'h1', proofId: 'p1', spotCheckId: 'sc-1', raisedBy: 'u1', memberIds: members, reason: 'Sink still full', idempotencyKey: 'r1' });
  const b = await raiseDispute(deps, { householdId: 'h1', proofId: 'p1', spotCheckId: 'sc-1', raisedBy: 'u1', memberIds: members, reason: 'Sink still full', idempotencyKey: 'r1' });
  assert.equal(a.ok && b.ok, true);
  assert.equal(a.dispute.id, b.dispute.id);
  const e1 = await addDisputeEvidence(deps, { householdId: 'h1', disputeId: a.dispute.id, authorId: 'u2', memberIds: members, body: 'Photo of dishes', attachmentRef: 's3://ev/1', idempotencyKey: 'e1' });
  const e2 = await addDisputeEvidence(deps, { householdId: 'h1', disputeId: a.dispute.id, authorId: 'u2', memberIds: members, body: 'Photo of dishes', idempotencyKey: 'e1' });
  assert.equal(e1.ok && e2.ok, true);
  assert.equal(e1.evidence.id, e2.evidence.id);
  const log = await getDisputeLog(deps, a.dispute.id);
  assert.deepEqual(log.map((l) => l.eventType), ['raised', 'evidence_added']);
});

test('housemate vote resolves on majority, blocks duplicate votes and closes further writes', async () => {
  const deps = mk();
  const r = await raiseDispute(deps, { householdId: 'h1', proofId: 'p1', raisedBy: 'u1', memberIds: members, reason: 'Missed floor', idempotencyKey: 'r1' });
  assert.equal(r.ok, true);
  assert.deepEqual(await voteOnDispute(deps, { householdId: 'h1', disputeId: r.dispute.id, voterId: 'outsider', memberIds: members, verdict: 'upheld' }), { ok: false, code: 'forbidden' });
  const v1 = await voteOnDispute(deps, { householdId: 'h1', disputeId: r.dispute.id, voterId: 'u1', memberIds: members, verdict: 'upheld' });
  assert.equal(v1.ok && !v1.resolved, true);
  assert.deepEqual(await voteOnDispute(deps, { householdId: 'h1', disputeId: r.dispute.id, voterId: 'u1', memberIds: members, verdict: 'overturned' }), { ok: false, code: 'already_voted' });
  const v2 = await voteOnDispute(deps, { householdId: 'h1', disputeId: r.dispute.id, voterId: 'u2', memberIds: members, verdict: 'upheld' });
  assert.equal(v2.ok && v2.resolved, true);
  assert.equal(v2.dispute.status, 'upheld');
  assert.equal(v2.dispute.resolvedByMode, 'vote');
  assert.deepEqual(await voteOnDispute(deps, { householdId: 'h1', disputeId: r.dispute.id, voterId: 'u3', memberIds: members, verdict: 'overturned' }), { ok: false, code: 'closed' });
  assert.deepEqual(await addDisputeEvidence(deps, { householdId: 'h1', disputeId: r.dispute.id, authorId: 'u3', memberIds: members, body: 'late', idempotencyKey: 'e2' }), { ok: false, code: 'closed' });
  const log = await getDisputeLog(deps, r.dispute.id);
  assert.deepEqual(log.map((l) => l.eventType), ['raised', 'vote_cast', 'vote_cast', 'resolved']);
});

test('lead decision resolves open dispute, rejects non-leads, and is idempotent', async () => {
  const deps = mk();
  const r = await raiseDispute(deps, { householdId: 'h1', proofId: 'p2', raisedBy: 'u1', memberIds: members, reason: 'Wrong room', idempotencyKey: 'r2' });
  assert.equal(r.ok, true);
  assert.deepEqual(await resolveDisputeAsLead(deps, { householdId: 'h1', disputeId: r.dispute.id, actorId: 'u2', actorRole: 'member', verdict: 'overturned', idempotencyKey: 'l0' }), { ok: false, code: 'forbidden' });
  const l1 = await resolveDisputeAsLead(deps, { householdId: 'h1', disputeId: r.dispute.id, actorId: 'u1', actorRole: 'lead', verdict: 'overturned', note: 'Checked in person', idempotencyKey: 'l1' });
  const l2 = await resolveDisputeAsLead(deps, { householdId: 'h1', disputeId: r.dispute.id, actorId: 'u1', actorRole: 'lead', verdict: 'overturned', idempotencyKey: 'l1' });
  assert.equal(l1.ok && l2.ok, true);
  assert.equal(l1.dispute.resolvedByMode, 'lead');
  assert.equal(l1.dispute.status, 'overturned');
  assert.equal(l2.dispute.status, 'overturned');
});
