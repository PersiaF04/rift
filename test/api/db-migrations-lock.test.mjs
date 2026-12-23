// Applied migrations are immutable: staging rejects any checksum drift (#365), so edits must land as new files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadMigrations, runMigrations } from '../../services/api/src/db/migrate.ts';
import { freshDb, skip } from './helper.mjs';

const LOCK = JSON.parse(readFileSync(new URL('../../services/api/db/migrations.lock.json', import.meta.url), 'utf8'));

test('every migration matches its locked checksum and every new file is added to the lock', async () => {
  const files = await loadMigrations();
  const drifted = files.filter((f) => LOCK[f.name] !== undefined && LOCK[f.name] !== f.checksum).map((f) => f.name);
  assert.deepEqual(drifted, [], 'applied migrations changed; restore them and put the change in a new .sql file');
  const unlocked = files.filter((f) => LOCK[f.name] === undefined).map((f) => f.name);
  assert.deepEqual(unlocked, [], 'add new migrations to services/api/db/migrations.lock.json');
  const removed = Object.keys(LOCK).filter((name) => !files.some((f) => f.name === name));
  assert.deepEqual(removed, [], 'locked migrations must not be deleted or renamed');
});

test('postgres: the full migration set applies to an empty schema and a rerun skips everything', { skip }, async (t) => {
  const { db, done } = await freshDb({ migrate: false });
  t.after(done);
  const files = await loadMigrations();
  assert.equal((await runMigrations(db, files)).applied.length, files.length);
  assert.deepEqual((await runMigrations(db, files)).skipped, files.map((f) => f.name));
  const { rows } = await db.query("SELECT data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'members' AND column_name = 'player_id'");
  assert.equal(rows[0]?.data_type, 'text', 'household members reference players(id) from accounts.sql');
});
