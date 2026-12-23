import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMigrations, MIGRATION_LOCK_KEY, openPgDb, runMigrations } from '../../services/api/src/db/migrate.ts';
import { seedPostgres } from '../../services/api/src/db/seed.ts';

function fakeDb() {
  const migrations = new Map(), seedRuns = new Map(), players = new Map(), members = new Map(), locks = [], isolations = [];
  const insertBatch = (sql, params) => {
    if (sql.startsWith('INSERT INTO players')) {
      const [ids, xps, hids] = params;
      for (let i = 0; i < ids.length; i++) if (!players.has(ids[i])) players.set(ids[i], { xp: xps[i], hid: hids[i] });
    } else if (sql.startsWith('INSERT INTO household_members')) {
      const [hids, pids, roles] = params;
      for (let i = 0; i < pids.length; i++) if (!members.has(`${hids[i]}:${pids[i]}`)) members.set(`${hids[i]}:${pids[i]}`, { hid: hids[i], pid: pids[i], role: roles[i] });
    }
  };
  const query = async (sql, params = []) => {
    if (sql.includes('pg_advisory_xact_lock')) { locks.push(params[0]); return { rows: [] }; }
    if (sql.startsWith('SELECT name, checksum FROM schema_migrations')) return { rows: [...migrations.entries()].map(([name, checksum]) => ({ name, checksum })) };
    if (sql.startsWith('INSERT INTO schema_migrations')) { migrations.set(params[0], params[1]); return { rows: [] }; }
    if (sql.startsWith('SELECT config FROM seed_runs')) return { rows: seedRuns.has(params[0]) ? [{ config: seedRuns.get(params[0]) }] : [] };
    if (sql.startsWith('INSERT INTO seed_runs')) { seedRuns.set(params[0], params[1]); return { rows: [] }; }
    insertBatch(sql, params);
    return { rows: [] };
  };
  return { query, async tx(fn, opts = {}) { isolations.push(opts.isolation); return fn({ query }); }, migrations, players, members, locks, isolations };
}

test('loadMigrations discovers sorted SQL files in services/api/db with sha256 checksums', async () => {
  const files = await loadMigrations();
  assert.ok(files.length >= 8);
  assert.deepEqual(files.map((f) => f.name), [...files.map((f) => f.name)].sort());
  assert.ok(files.every((f) => /^[a-f0-9]{64}$/.test(f.checksum) && f.sql.length > 0));
});

test('runMigrations locks under READ COMMITTED, applies once, skips on rerun and rejects drift', async () => {
  const db = fakeDb(), files = await loadMigrations();
  const first = await runMigrations(db, files);
  assert.equal(first.applied.length, files.length);
  assert.deepEqual(first.skipped, []);
  assert.deepEqual(db.locks, [MIGRATION_LOCK_KEY]);
  assert.deepEqual(db.isolations, ['READ COMMITTED']);
  assert.deepEqual((await runMigrations(db, files)).skipped, files.map((f) => f.name));
  await assert.rejects(() => runMigrations(db, [{ ...files[0], checksum: '0'.repeat(64) }, ...files.slice(1)]), /checksum mismatch/);
  assert.throws(() => openPgDb(''), /DATABASE_URL is required/);
});

test('seedPostgres batches deterministically, assigns one lead per household and rejects config drift', async () => {
  const db = fakeDb();
  const cfg = { players: 500, seed: 42, heavyCount: 1, heavySize: 50, soloShare: 0.2, batchSize: 120 };
  const sum = await seedPostgres(db, cfg);
  assert.equal(sum.memberRows + sum.soloPlayers, 500);
  assert.equal(db.players.size, 500);
  assert.equal(db.members.size, sum.memberRows);
  const leads = new Map();
  for (const m of db.members.values()) if (m.role === 'lead') leads.set(m.hid, (leads.get(m.hid) ?? 0) + 1);
  assert.equal(leads.size, sum.households);
  assert.ok([...leads.values()].every((c) => c === 1));
  await seedPostgres(db, cfg);
  assert.equal(db.players.size, 500);
  await assert.rejects(() => seedPostgres(db, { ...cfg, heavySize: 30 }), /seed config mismatch/);
  assert.equal(db.members.size, sum.memberRows);
  await assert.rejects(() => seedPostgres(db, { players: 10, batchSize: 0 }), RangeError);
});
