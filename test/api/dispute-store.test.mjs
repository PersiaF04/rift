import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMemoryDisputeStore } from '../../services/api/src/modules/households/dispute-store.ts';

test('dispute log is append-only and frozen in memory', async () => {
  const store = createMemoryDisputeStore();
  await store.create({
    id: 'd1', householdId: 'h1', proofId: 'p1', spotCheckId: null, raisedBy: 'u1',
    reason: 'Incomplete', status: 'open', resolvedByMode: null, resolvedBy: null,
    idempotencyKey: 'k1', createdAt: 1000, resolvedAt: null,
  });
  const log = await store.listLog('d1');
  assert.equal(log.length, 1);
  assert.equal(log[0].eventType, 'raised');
  assert.throws(() => { log.push(log[0]); }, TypeError);
  assert.throws(() => { log[0].eventType = 'resolved'; }, TypeError);
  assert.throws(() => { log[0].payload.reason = 'tampered'; }, TypeError);
  assert.equal('updateLog' in store || 'deleteLog' in store, false);
});

test('SQL schema enforces append-only dispute_log trigger and unique constraints', () => {
  const sql = readFileSync(new URL('../../services/api/db/disputes.sql', import.meta.url), 'utf8');
  assert.match(sql, /BEFORE UPDATE OR DELETE ON dispute_log/i);
  assert.match(sql, /PRIMARY KEY \(dispute_id, voter_id\)/i);
  assert.match(sql, /SERIALIZABLE/i);
});
