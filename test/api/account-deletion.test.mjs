import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DELETION_CONFIRMATION, DELETION_ISOLATION, HARD_DELETE_WINDOW_MS,
  createMemoryDeletionStore, hashPlayerId, rebalanceHousehold, requestAccountDeletion, runHardDeleteJob,
} from '../../services/api/src/account/deletion.ts';

const mk = (seed) => {
  const clock = { t: Date.parse('2026-12-01T00:00:00.000Z') };
  const mem = createMemoryDeletionStore(seed);
  return { clock, mem, deps: { store: mem.store, now: () => clock.t } };
};

test('typed confirmation and idempotency key are required before scheduling deletion', async () => {
  const { deps, mem } = mk({ players: ['p1'] });
  for (const bad of ['', 'delete my account', 'DELETE']) {
    assert.deepEqual(await requestAccountDeletion(deps, { playerId: 'p1', confirmation: bad, idempotencyKey: 'k1' }), { ok: false, error: 'confirmation_mismatch' });
  }
  assert.deepEqual(await requestAccountDeletion(deps, { playerId: 'p1', confirmation: DELETION_CONFIRMATION, idempotencyKey: ' ' }), { ok: false, error: 'invalid_idempotency_key' });
  assert.equal(mem.outbox.length, 0);
});

test('scheduling is idempotent by client key and rejects conflicts', async () => {
  const { deps, mem } = mk({ players: ['p1', 'p2'] });
  const a = await requestAccountDeletion(deps, { playerId: 'p1', confirmation: DELETION_CONFIRMATION, idempotencyKey: 'k1' });
  const b = await requestAccountDeletion(deps, { playerId: 'p1', confirmation: DELETION_CONFIRMATION, idempotencyKey: 'k1' });
  assert.equal(a.ok, true);
  assert.deepEqual(b, a);
  assert.equal(mem.outbox.length, 1);
  assert.deepEqual(await requestAccountDeletion(deps, { playerId: 'p2', confirmation: DELETION_CONFIRMATION, idempotencyKey: 'k1' }), { ok: false, error: 'idempotency_conflict' });
  assert.deepEqual(await requestAccountDeletion(deps, { playerId: 'p1', confirmation: DELETION_CONFIRMATION, idempotencyKey: 'k2' }), { ok: false, error: 'already_scheduled' });
});

test('hard-delete job waits 30 days, purges player, rebalances households, writes PII-free tombstone and outbox', async () => {
  const { deps, clock, mem } = mk({
    players: ['p1', 'p2', 'p3'],
    households: [
      { id: 'h1', leadId: 'p1', memberIds: ['p1', 'p2', 'p3'], rotaSlots: { mon: 'p1', tue: 'p1', wed: 'p2', thu: 'p1' } },
      { id: 'h2', leadId: 'p1', memberIds: ['p1'], rotaSlots: { fri: 'p1' } },
    ],
  });
  await requestAccountDeletion(deps, { playerId: 'p1', confirmation: DELETION_CONFIRMATION, idempotencyKey: 'k1' });
  clock.t += HARD_DELETE_WINDOW_MS - 1;
  assert.deepEqual(await runHardDeleteJob(deps), []);
  assert.equal(mem.players.has('p1'), true);
  clock.t += 1;
  const done = await runHardDeleteJob(deps);
  assert.equal(done.length, 1);
  assert.equal(mem.players.has('p1'), false);
  assert.equal(done[0].playerIdHash, hashPlayerId('p1'));
  assert.equal(JSON.stringify(done[0]).includes('p1'), false);
  assert.equal(done[0].householdsRebalanced, 2);
  assert.equal(done[0].reassignedSlots, 3);
  assert.deepEqual(mem.households.get('h1'), { id: 'h1', leadId: 'p2', memberIds: ['p2', 'p3'], rotaSlots: { mon: 'p3', thu: 'p2', tue: 'p3', wed: 'p2' } });
  assert.deepEqual(mem.households.get('h2'), { id: 'h2', leadId: '', memberIds: [], rotaSlots: {} });
  assert.deepEqual(mem.outbox.map((e) => e.type), ['account.deletion_requested', 'account.hard_deleted']);
  assert.ok(mem.isolations.every((i) => i === DELETION_ISOLATION));
  assert.deepEqual(await runHardDeleteJob(deps), []);
});

test('rebalanceHousehold keeps existing lead when a non-lead leaves', () => {
  const res = rebalanceHousehold({ id: 'h1', leadId: 'p1', memberIds: ['p1', 'p2'], rotaSlots: { a: 'p1', b: 'p2' } }, 'p2');
  assert.equal(res.dissolved, false);
  assert.equal(res.household.leadId, 'p1');
  assert.deepEqual(res.household.rotaSlots, { a: 'p1', b: 'p1' });
});
