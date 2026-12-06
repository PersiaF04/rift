import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDb, skip } from "./helper.mjs";
import { migrateUp, migrateDown } from "../../services/api/src/db/migrate.ts";

const TABLES = ["players", "households", "members", "rotas", "quests", "proofs", "xp_ledger", "idempotency_keys",
  "outbox", "queue_messages", "dedupe_seen", "schema_migrations"];
const tables = async (t) =>
  (await t.db.query("SELECT table_name FROM information_schema.tables WHERE table_schema = $1", [t.schema])).rows.map((r) => r.table_name).sort();

test("up creates all twelve tables", { skip }, async () => {
  const t = await freshDb();
  try { assert.deepEqual(await tables(t), [...TABLES].sort()); } finally { await t.done(); }
});

test("up is idempotent and down then up round-trips", { skip }, async () => {
  const t = await freshDb();
  try {
    assert.deepEqual(await migrateUp(t.db), []);
    assert.deepEqual(await migrateDown(t.db, 4), ["0004_queue", "0003_outbox", "0002_idempotency_xp", "0001_core"]);
    assert.deepEqual(await tables(t), ["schema_migrations"]);
    assert.equal((await migrateUp(t.db)).length, 4);
    assert.deepEqual(await tables(t), [...TABLES].sort());
  } finally { await t.done(); }
});

test("concurrent runners are serialised", { skip }, async () => {
  const t = await freshDb({ migrate: false });
  try {
    const out = await Promise.all([migrateUp(t.db), migrateUp(t.db), migrateUp(t.db)]);
    assert.deepEqual(out.map((a) => a.length).sort(), [0, 0, 4]);
  } finally { await t.done(); }
});
