import test from 'node:test';
import assert from 'node:assert/strict';
import { DELETION_CONFIRMATION, createMemoryDeletionStore, requestAccountDeletion } from '../../services/api/src/account/deletion.ts';
import { createPgDeletionScheduler } from '../../services/api/src/account/pg-deletion.ts';
import { freshDb, skip } from './helper.mjs';

const T0 = Date.parse('2026-12-01T00:00:00.000Z');
const ask = (store, playerId, idempotencyKey) =>
  requestAccountDeletion({ store, now: () => T0 }, { playerId, confirmation: DELETION_CONFIRMATION, idempotencyKey });

// The answers the memory store gives, through the function the route will call.
async function schedulesLikeTheMemoryStore(store) {
  const a = await ask(store, 'p1', 'k1');
  assert.deepEqual(a, { ok: true, request: {
    playerId: 'p1', idempotencyKey: 'k1', status: 'pending', requestedAt: '2026-12-01T00:00:00.000Z',
    hardDeleteAt: '2026-12-31T00:00:00.000Z', completedAt: null,
  } });
  assert.deepEqual(await ask(store, 'p1', 'k1'), a, 'a retried key answers with the same request');
  assert.deepEqual(await ask(store, 'p2', 'k1'), { ok: false, error: 'idempotency_conflict' });
  assert.deepEqual(await ask(store, 'p1', 'k2'), { ok: false, error: 'already_scheduled' });
}

test('memory: the reference answers', () => schedulesLikeTheMemoryStore(createMemoryDeletionStore({ players: ['p1', 'p2'] }).store));

test('postgres: the same answers, one outbox row per request, and racing requests schedule once', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const store = createPgDeletionScheduler(db);
  await schedulesLikeTheMemoryStore(store);
  const outbox = async () => (await db.query("SELECT payload FROM outbox WHERE topic = 'account.deletion_requested' ORDER BY pos")).rows.map((r) => r.payload);
  assert.deepEqual(await outbox(), [{ playerId: 'p1', hardDeleteAt: '2026-12-31T00:00:00.000Z' }]);

  const sameKey = await Promise.all([ask(store, 'p3', 'k3'), ask(store, 'p3', 'k3')]);
  assert.deepEqual(sameKey[0], sameKey[1], 'a double-tap with one key gets one request back twice');
  const twoKeys = (await Promise.all([ask(store, 'p4', 'k4a'), ask(store, 'p4', 'k4b')])).map((r) => r.ok || r.error);
  assert.deepEqual(twoKeys.sort(), ['already_scheduled', true]);
  const oneKeyTwoPlayers = (await Promise.all([ask(store, 'p5', 'k5'), ask(store, 'p6', 'k5')])).map((r) => r.ok || r.error);
  assert.deepEqual(oneKeyTwoPlayers.sort(), ['idempotency_conflict', true], 'the UNIQUE key decides, never a 500');
  assert.deepEqual((await outbox()).map((p) => p.playerId).slice(0, 3), ['p1', 'p3', 'p4']);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM account_deletions')).rows[0].n, 4);
});
