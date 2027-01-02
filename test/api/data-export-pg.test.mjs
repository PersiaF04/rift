import test from 'node:test';
import assert from 'node:assert/strict';
import { DATA_INVENTORY_SECTIONS, createPgPlayerData, exportPlayerData } from '../../services/api/src/privacy/index.ts';
import { freshDb, skip } from './helper.mjs';

const seed = async (db, id) => {
  await db.query("INSERT INTO players (id, status, xp, created_at) VALUES ($1, 'anonymous', 40, '2026-12-01T00:00:00Z')", [id]);
  await db.query("INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, created_at) VALUES ($1 || '-pr', $1, 'r1', 'chore', 2, 'k', '2026-12-02T00:00:00Z')", [id]);
  await db.query("INSERT INTO xp_grants (proof_id, player_id, xp, source, granted_at) VALUES ($1 || '-pr', $1, 40, 'verdict', '2026-12-02T01:00:00Z')", [id]);
  await db.query(`INSERT INTO custom_quests (id, player_id, idempotency_key, title, task_type, effort, proof_kind, created_at)
    VALUES ($1 || '-q', $1, 'k', 'Water the plants', 'chore', 1, 'housemate', '2026-12-03T00:00:00Z')`, [id]);
  await db.query(`INSERT INTO data_exports (id, player_id, status, requested_at, expires_at)
    VALUES ($1 || '-ex', $1, 'pending', '2026-12-04T00:00:00Z', '2026-12-11T00:00:00Z')`, [id]);
  await db.query(`INSERT INTO linked_services (player_id, service_id, status, handle, updated_at)
    VALUES ($1, 'reading', 'connected', $1 || '-reads', '2026-12-05T00:00:00Z'), ($1, 'github', 'connecting', NULL, '2026-12-06T00:00:00Z')`, [id]);
};

test('postgres: a player the server does not know reads as null, and the export answers not_found', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const data = createPgPlayerData(db);
  assert.equal(await data.read('nobody'), null);
  const result = await exportPlayerData({ data, media: { listOwned: async () => [] }, now: () => new Date(0) }, 'nobody');
  assert.deepEqual(result, { ok: false, reason: 'not_found' });
});

test('postgres: every export section holds only the player\'s own rows, without player_id or the account key', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await seed(db, 'p1');
  await seed(db, 'p2');
  await db.query("UPDATE players SET account_key = 'apple:sub-1' WHERE id = 'p1'");
  await db.query("INSERT INTO player_profiles (player_id, handle, timezone, energy_pattern, updated_at) VALUES ('p1', 'kestrel', 'Europe/London', 'morning', now())");
  await db.query("INSERT INTO households (id, name) VALUES ('00000000-0000-4000-8000-000000000001', 'Flat 4')");
  await db.query("INSERT INTO members (household_id, player_id, role) VALUES ('00000000-0000-4000-8000-000000000001', 'p1', 'lead')");
  const records = await createPgPlayerData(db).read('p1');
  assert.deepEqual(Object.keys(records).sort(), [...DATA_INVENTORY_SECTIONS].sort());
  assert.deepEqual(records.account.player, { id: 'p1', status: 'anonymous', created_at: '2026-12-01T00:00:00+00:00', claimed_at: null });
  assert.equal(records.account.profile.handle, 'kestrel');
  assert.deepEqual(records.account.data_exports.map((e) => [e.id, e.status]), [['p1-ex', 'pending']]);
  assert.deepEqual(records.account.linked_services, [
    { service_id: 'github', status: 'connecting', handle: null, note: null, updated_at: '2026-12-06T00:00:00+00:00' },
    { service_id: 'reading', status: 'connected', handle: 'p1-reads', note: null, updated_at: '2026-12-05T00:00:00+00:00' },
  ]);
  assert.deepEqual(records.households.map((h) => [h.name, h.role, h.closed_at]), [['Flat 4', 'lead', null]]);
  assert.deepEqual(records.quests.map((q) => q.title), ['Water the plants']);
  assert.deepEqual(records.proofs.map((p) => p.id), ['p1-pr']);
  assert.equal(records.progression.xp, 40);
  assert.deepEqual(records.progression.xp_grants.map((g) => g.proof_id), ['p1-pr']);
  assert.deepEqual(records.progression.rank_trials, []);
  assert.deepEqual(records.subscriptions, []);
  const text = JSON.stringify(records);
  assert.doesNotMatch(text, /p2|player_id|apple:sub-1/);
});

test('postgres: a player with no profile, household or quests still gets every section, empty', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p3', 'anonymous', now())");
  const records = await createPgPlayerData(db).read('p3');
  assert.equal(records.account.profile, null);
  assert.deepEqual(records.account.data_exports, []);
  assert.deepEqual(records.account.linked_services, []);
  for (const section of ['households', 'quests', 'proofs', 'subscriptions']) assert.deepEqual(records[section], [], section);
  assert.deepEqual(records.progression, { xp: 0, xp_grants: [], rank_trials: [] });
});
