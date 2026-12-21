import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMemoryDisputeStore } from '../../services/api/src/modules/households/index.ts';

test('dispute log is append-only, ordered, frozen at runtime, and trigger-guarded in SQL', async () => {
  const store = createMemoryDisputeStore();
  const created = await store.create({
    id: 'd1', householdId: 'h1', proofId: 'p1', spotCheckId: null, raisedBy: 'sam', reason: 'bins',
    status: 'open', resolutionKind: null, resolvedBy: null, evidence: [], votes: {},
    createdAt: '2026-12-21T00:00:00.000Z', resolvedAt: null,
  }, 'k-log-1');
  assert.equal(created.replayed, false);
  assert.equal('_ev' in created.record || '_votes' in created.record, false);
  assert.equal(Object.isFrozen(created.record.evidence) && Object.isFrozen(created.record.votes), true);
  await store.resolveByLead({ disputeId: 'd1', householdId: 'h1', leadId: 'ali', outcome: 'uphold', note: 'done', now: '2026-12-21T00:01:00.000Z' });

  const log = await store.getLog('d1');
  assert.deepEqual(log.map((e) => [e.seq, e.action]), [[1, 'raised'], [2, 'resolved']]);
  assert.throws(() => { log.push(log[0]); }, TypeError);
  assert.throws(() => { log[0].action = 'edited'; }, TypeError);
  assert.throws(() => { log[0].detail.reason = 'tampered'; }, TypeError);
  assert.equal('updateLog' in store || 'deleteLog' in store, false);

  const sql = readFileSync(new URL('../../services/api/db/disputes.sql', import.meta.url), 'utf8');
  assert.match(sql, /BEFORE UPDATE OR DELETE ON dispute_log/i);
  assert.match(sql, /dispute_log is append-only/i);
});
