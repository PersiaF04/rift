import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { freshDb, skip } from "./helper.mjs";
import { withIdempotency } from "../../services/api/src/idempotency.ts";

async function seedPlayer(db) {
  const id = randomUUID();
  await db.query("INSERT INTO players (id, handle) VALUES ($1, $2)", [id, `p-${id}`]);
  return id;
}
const grant = (player, source) => async (tx) => {
  await tx.query("INSERT INTO xp_ledger (player_id, source_kind, source_id, amount) VALUES ($1,'proof',$2,10)", [player, source]);
  return { granted: 10 };
};

test("the same key twice in parallel gives one effect and a replay", { skip }, async () => {
  const t = await freshDb();
  try {
    const p = await seedPlayer(t.db);
    const key = randomUUID();
    const rs = await Promise.all([1, 2, 3].map(() => withIdempotency(t.db, "grant", key, grant(p, "s1"))));
    assert.equal(rs.filter((r) => r.replayed).length, 2);
    assert.ok(rs.every((r) => r.response.granted === 10));
    assert.equal((await t.db.query("SELECT 1 FROM xp_ledger")).rowCount, 1);
  } finally { await t.done(); }
});

test("a failed effect rolls the key back so a retry runs", { skip }, async () => {
  const t = await freshDb();
  try {
    await assert.rejects(withIdempotency(t.db, "grant", "k", async () => { throw new Error("boom"); }), /boom/);
    assert.equal((await t.db.query("SELECT 1 FROM idempotency_keys")).rowCount, 0);
    const r = await withIdempotency(t.db, "grant", "k", async () => ({ ok: true }));
    assert.equal(r.replayed, false);
  } finally { await t.done(); }
});

test("two grants for one source with different keys leave one ledger row", { skip }, async () => {
  const t = await freshDb();
  try {
    const p = await seedPlayer(t.db);
    const rs = await Promise.allSettled([
      withIdempotency(t.db, "grant", "a", grant(p, "s1")),
      withIdempotency(t.db, "grant", "b", grant(p, "s1")),
    ]);
    assert.equal(rs.filter((r) => r.status === "rejected").length, 1);
    assert.equal((await t.db.query("SELECT 1 FROM xp_ledger")).rowCount, 1);
  } finally { await t.done(); }
});

test("a rota slot can exist once", { skip }, async () => {
  const t = await freshDb();
  try {
    const [h, r] = [randomUUID(), randomUUID()];
    await t.db.query("INSERT INTO households (id, name) VALUES ($1,'h')", [h]);
    await t.db.query("INSERT INTO rotas (id, household_id, name) VALUES ($1,$2,'r')", [r, h]);
    const q = () => t.db.query("INSERT INTO quests (id, rota_id, slot, title) VALUES ($1,$2,'mon','dishes')", [randomUUID(), r]);
    await q();
    await assert.rejects(q(), /unique/);
  } finally { await t.done(); }
});
