import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryDisputeStore, raiseDispute, addDisputeEvidence, voteOnDispute, decideDisputeAsLead, getDisputeLog,
} from '../../services/api/src/modules/households/index.ts';

const members = [
  { playerId: 'ali', role: 'lead' },
  { playerId: 'sam', role: 'member' },
  { playerId: 'jo', role: 'member' },
];
const mk = () => {
  let t = 1_700_000_000_000;
  return { store: createMemoryDisputeStore(), now: () => (t += 1000) };
};

test('raise dispute with evidence, add evidence, and resolve by majority vote', async () => {
  const deps = mk();
  assert.deepEqual(await raiseDispute(deps, { householdId: 'h1', proofId: 'p1', actorId: 'outsider', members, reason: 'blurry', idempotencyKey: 'k0' }), { ok: false, reason: 'forbidden' });
  const raised = await raiseDispute(deps, { householdId: 'h1', proofId: 'p1', actorId: 'sam', members, reason: 'sink still full', evidence: [{ kind: 'photo', ref: 'redacted://1' }], idempotencyKey: 'k1' });
  assert.equal(raised.ok && !raised.replayed, true);
  const replay = await raiseDispute(deps, { householdId: 'h1', proofId: 'p1', actorId: 'sam', members, reason: 'sink still full', idempotencyKey: 'k1' });
  assert.equal(replay.ok && replay.replayed, true);

  const id = raised.record.id;
  const ev = await addDisputeEvidence(deps, { disputeId: id, householdId: 'h1', actorId: 'jo', members, kind: 'note', ref: 'checked at 9pm' });
  assert.equal(ev.ok && ev.record.evidence.length, 2);

  const v1 = await voteOnDispute(deps, { disputeId: id, householdId: 'h1', actorId: 'sam', members, vote: 'overturn' });
  assert.equal(v1.ok && !v1.resolved, true);
  assert.deepEqual(await voteOnDispute(deps, { disputeId: id, householdId: 'h1', actorId: 'sam', members, vote: 'overturn' }), { ok: false, reason: 'already_voted' });

  const v2 = await voteOnDispute(deps, { disputeId: id, householdId: 'h1', actorId: 'jo', members, vote: 'overturn' });
  assert.equal(v2.ok && v2.resolved, true);
  assert.equal(v2.record.status, 'overturned');
  assert.equal(v2.record.resolutionKind, 'vote');
  assert.deepEqual(await addDisputeEvidence(deps, { disputeId: id, householdId: 'h1', actorId: 'ali', members, kind: 'note', ref: 'late' }), { ok: false, reason: 'closed' });

  const log = await getDisputeLog(deps, id);
  assert.deepEqual(log.map((e) => e.action), ['raised', 'evidence_added', 'voted', 'voted', 'resolved']);
});

test('lead decision enforces role, rejects cross-household, and concurrent resolution settles once', async () => {
  const deps = mk();
  const { record } = await raiseDispute(deps, { householdId: 'h1', proofId: 'p2', actorId: 'sam', members, reason: 'missed floor', idempotencyKey: 'k2' });
  assert.deepEqual(await decideDisputeAsLead(deps, { disputeId: record.id, householdId: 'h1', actorId: 'sam', members, outcome: 'uphold', note: 'nope' }), { ok: false, reason: 'forbidden' });
  assert.deepEqual(await decideDisputeAsLead(deps, { disputeId: record.id, householdId: 'h2', actorId: 'ali', members, outcome: 'uphold', note: 'wrong house' }), { ok: false, reason: 'not_found' });

  const [a, b] = await Promise.all([
    decideDisputeAsLead(deps, { disputeId: record.id, householdId: 'h1', actorId: 'ali', members, outcome: 'uphold', note: 'verified' }),
    decideDisputeAsLead(deps, { disputeId: record.id, householdId: 'h1', actorId: 'ali', members, outcome: 'overturn', note: 'second' }),
  ]);
  assert.equal([a, b].filter((r) => r.ok).length, 1);
  assert.equal([a, b].filter((r) => !r.ok)[0].reason, 'closed');
});
