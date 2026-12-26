import test from 'node:test';
import assert from 'node:assert/strict';
import { createCustomQuest, createPgCustomQuestStore, createVerificationGate } from '../../services/api/src/modules/quests-rota/index.ts';
import { freshDb, skip } from './helper.mjs';

const AT = Date.UTC(2026, 11, 26, 9);
const quest = (over = {}) => ({
  id: 'q1', playerId: 'p1', title: 'Wipe kitchen counters', taskType: 'chore', effort: 2, proofKind: 'housemate', createdAt: new Date(AT).toISOString(), ...over,
});

async function setup(t) {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now()), ('p2', 'anonymous', now())");
  return { db, store: createPgCustomQuestStore(db) };
}

test('postgres: a retried key returns the first quest; a new key or another player adds a row', { skip }, async (t) => {
  const { db, store } = await setup(t);
  assert.deepEqual(await store.listByPlayer('p1'), []);
  const first = await store.insertIdempotent('k1', quest());
  assert.deepEqual(first, quest());
  assert.deepEqual(await store.insertIdempotent('k1', quest({ id: 'q-retry', title: 'Other', effort: 3 })), first);
  const second = await store.insertIdempotent('k2', quest({ id: 'q2', title: 'Read a chapter', taskType: 'reading', proofKind: 'recall', createdAt: new Date(AT + 1000).toISOString() }));
  const theirs = await store.insertIdempotent('k1', quest({ id: 'q3', playerId: 'p2' }));
  assert.deepEqual(await store.listByPlayer('p1'), [first, second], 'oldest first, only the caller\'s');
  assert.deepEqual(await store.listByPlayer('p2'), [theirs]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM custom_quests')).rows[0].n, 3);
});

test('postgres: concurrent retries of one key settle on a single quest', { skip }, async (t) => {
  const { db, store } = await setup(t);
  const out = await Promise.all([1, 2, 3, 4, 5].map((n) => store.insertIdempotent('k1', quest({ id: `q${n}` }))));
  assert.equal(new Set(out.map((q) => q.id)).size, 1, JSON.stringify(out.map((q) => q.id)));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM custom_quests')).rows[0].n, 1);
});

test('postgres: createCustomQuest validates before the store, and the table refuses bad rows and unknown players', { skip }, async (t) => {
  const { store } = await setup(t);
  const deps = { store, gate: createVerificationGate(), now: () => AT, id: () => 'q-made' };
  const input = { playerId: 'p1', title: '  Fold laundry ', taskType: 'chore', effort: 1, proofKind: 'housemate', idempotencyKey: 'k9' };
  assert.deepEqual(await createCustomQuest(deps, input), { ok: true, quest: quest({ id: 'q-made', title: 'Fold laundry', effort: 1 }) });
  assert.deepEqual(await createCustomQuest(deps, { ...input, proofKind: 'camera' }), { ok: false, reason: 'camera_not_gated' });
  assert.equal((await store.listByPlayer('p1')).length, 1);
  await assert.rejects(store.insertIdempotent('k1', quest({ playerId: 'nobody' })), /foreign key/);
  await assert.rejects(store.insertIdempotent('k2', quest({ id: 'q-bad', effort: 4 })), /check constraint/);
  await assert.rejects(store.insertIdempotent('k3', quest({ id: 'q-bad2', title: 'x'.repeat(81) })), /check constraint/);
});
