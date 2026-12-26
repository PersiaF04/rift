import test from 'node:test';
import assert from 'node:assert/strict';
import { retryAllowedAt } from '@rift/rules';
import { createPgProgressReader } from '../../services/api/src/modules/progression/index.ts';
import { freshDb, skip } from './helper.mjs';

const NOW = 1_800_000_000_000;
const ts = (ms) => new Date(ms).toISOString();

async function withReader(fn) {
  const { db, done } = await freshDb();
  try {
    await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now()), ('p2', 'anonymous', now())");
    await fn(db, createPgProgressReader(db, () => NOW));
  } finally { await done(); }
}
const proof = (db, id, player, taskType, effort) => db.query(
  `INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, status) VALUES ($1, $2, 'r1', $3, $4, $1, 'approved')`,
  [id, player, taskType, effort],
);
const grant = (db, proofId, player, xp) => db.query(
  "INSERT INTO xp_grants (proof_id, player_id, xp, source, granted_at) VALUES ($1, $2, $3, 'verdict', now())", [proofId, player, xp],
);
const trial = (db, id, status, targetRank, expiresAt, passedAt = null) => db.query(
  `INSERT INTO rank_trials (id, player_id, from_rank, target_rank, status, start_key, started_at, expires_at, passed_at)
   VALUES ($1, 'p1', 'E', $3, $2, $1, $4, $4, $5)`,
  [id, status, targetRank, ts(expiresAt), passedAt && ts(passedAt)],
);

test('a new player is E with no XP and empty stats; an unknown one is null', { skip }, () => withReader(async (_db, reader) => {
  assert.deepEqual(await reader.read('p1'), {
    rank: 'E', totalXp: 0, openTrial: false, stats: { discipline: 0, focus: 0, order: 0, knowledge: 0, vitality: 0 },
  });
  assert.equal(await reader.read('ghost'), null);
}));

test('XP sums only the player\'s own grants and stats follow the paid proofs', { skip }, () => withReader(async (db, reader) => {
  await proof(db, 'pf1', 'p1', 'chore', 2);
  await proof(db, 'pf2', 'p1', 'reading', 3);
  await proof(db, 'pf3', 'p1', 'workout', 1);
  await proof(db, 'pf4', 'p2', 'coding', 3);
  await grant(db, 'pf1', 'p1', 40);
  await grant(db, 'pf2', 'p1', 60);
  await grant(db, 'pf4', 'p2', 99);
  const p = await reader.read('p1');
  assert.equal(p.totalXp, 100);
  assert.deepEqual(p.stats, { order: 2, discipline: 1, knowledge: 3, focus: 1, vitality: 0 });
}));

test('rank is the latest passed trial; open trials and the expiry cooldown are reported', { skip }, () => withReader(async (db, reader) => {
  await trial(db, 't1', 'passed', 'D', NOW - 9e7, NOW - 9e7);
  await trial(db, 't2', 'expired', 'C', NOW - 5e6);
  await trial(db, 't3', 'open', 'C', NOW + 1e6);
  assert.deepEqual(await reader.read('p1'), {
    rank: 'D', totalXp: 0, openTrial: true, cooldownUntil: retryAllowedAt(NOW - 5e6),
    stats: { discipline: 0, focus: 0, order: 0, knowledge: 0, vitality: 0 },
  });
  await db.query("UPDATE rank_trials SET expires_at = $1 WHERE id = 't3'", [ts(NOW - 1)]);
  const lapsed = await reader.read('p1');
  assert.deepEqual([lapsed.openTrial, lapsed.cooldownUntil], [false, retryAllowedAt(NOW - 1)]);
}));

test('a lapsed open trial nothing has swept yet still starts the cooldown', { skip }, () => withReader(async (db, reader) => {
  await trial(db, 't1', 'open', 'D', NOW - 1000);
  const p = await reader.read('p1');
  assert.deepEqual([p.openTrial, p.cooldownUntil], [false, retryAllowedAt(NOW - 1000)]);
}));

// Was: "an aggregate query that returns no row fails loudly". The reader was a player lookup plus separate aggregate
// queries in a REPEATABLE READ transaction; it is now one statement over `players` (#517), so a player with no
// aggregate row can't happen, and the property that matters is that it reads once and opens no transaction of its own.
test('the reader is one statement and opens no transaction, so it can join a keyed route\'s transaction', async () => {
  const sql = [];
  const row = { total: 30, paid: [{ task_type: 'chore', effort: 2 }], rank: 'D', open: false, expired_ms: null };
  const db = { query: async (q) => (sql.push(q), { rows: sql.length === 1 ? [row] : [] }), tx: () => { throw new Error('no transaction expected'); } };
  const reader = createPgProgressReader(db, () => NOW);
  assert.deepEqual(await reader.read('p1'), { rank: 'D', totalXp: 30, openTrial: false, stats: { discipline: 1, focus: 0, order: 2, knowledge: 0, vitality: 0 } });
  assert.equal(sql.length, 1);
  assert.equal(await reader.read('ghost'), null, 'no players row: null');
});
