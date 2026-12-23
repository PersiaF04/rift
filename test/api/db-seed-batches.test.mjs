import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSeed } from '../../scripts/perf/seed.ts';
import { seedPostgres } from '../../services/api/src/db/seed.ts';

// A fake Db that records every statement, so the batching runs without Postgres.
function recordingDb() {
  const calls = [];
  const tx = { query: async (sql, params) => (calls.push({ sql, params }), { rows: [], rowCount: 0 }) };
  return { calls, db: { tx: (fn) => fn(tx) } };
}

test('seedPostgres sends every player and member once, leads first, in batches', async () => {
  const cfg = { players: 40, seed: 7, heavyCount: 1, heavySize: 8 };
  const { calls, db } = recordingDb();
  const summary = await seedPostgres(db, { ...cfg, batchSize: 16, now: new Date(0) });
  const perf = generateSeed(cfg);
  const players = calls.filter((c) => c.sql.startsWith('INSERT INTO players')).map((c) => c.params);
  const members = calls.filter((c) => c.sql.startsWith('INSERT INTO household_members')).map((c) => c.params);
  assert.deepEqual(players.flatMap((p) => p[0]), Array.from({ length: 40 }, (_, i) => `seed-p-${i}`));
  assert.deepEqual(players.flatMap((p) => p[1]), Array.from(perf.xp));
  assert.deepEqual(players.flatMap((p) => p[2]), Array.from(perf.householdId, (h) => (h >= 0 ? `seed-h-${h}` : null)));
  const roles = members.flatMap((m) => m[2]), hids = members.flatMap((m) => m[0]);
  assert.equal(roles.length, perf.householdMembers.length);
  assert.equal(roles.filter((r) => r === 'lead').length, perf.householdCount);
  for (let h = 0; h < perf.householdCount; h++) assert.equal(roles[hids.indexOf(`seed-h-${h}`)], 'lead');
  assert.equal(summary.memberRows, perf.householdMembers.length);
  assert.ok(players.every((p) => p[0].length <= 16) && members.every((m) => m[0].length <= 16));
});
