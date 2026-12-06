import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Db } from "./ports.ts";

const DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));
const LOCK_KEY = 5_172_001; // serialises concurrent runners

function versions(dir: string): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".up.sql"))
    .map((f) => f.replace(".up.sql", ""))
    .sort();
}

async function prepare(q: { query: Db["query"] }) {
  await q.query("SELECT pg_advisory_xact_lock($1)", [LOCK_KEY]);
  await q.query("CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
}

export async function migrateUp(db: Db, dir = DIR): Promise<string[]> {
  return db.tx(async (q) => {
    await prepare(q);
    const done = new Set((await q.query<{ version: string }>("SELECT version FROM schema_migrations")).rows.map((r) => r.version));
    const applied: string[] = [];
    for (const v of versions(dir)) {
      if (done.has(v)) continue;
      await q.query(readFileSync(`${dir}${v}.up.sql`, "utf8"));
      await q.query("INSERT INTO schema_migrations (version) VALUES ($1)", [v]);
      applied.push(v);
    }
    return applied;
  });
}

export async function migrateDown(db: Db, steps = 1, dir = DIR): Promise<string[]> {
  return db.tx(async (q) => {
    await prepare(q);
    const rows = await q.query<{ version: string }>("SELECT version FROM schema_migrations ORDER BY version DESC LIMIT $1", [steps]);
    for (const { version } of rows.rows) {
      await q.query(readFileSync(`${dir}${version}.down.sql`, "utf8"));
      await q.query("DELETE FROM schema_migrations WHERE version = $1", [version]);
    }
    return rows.rows.map((r) => r.version);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const { createPgDb } = await import("./pg.ts");
  const db = createPgDb(url);
  const dir = process.argv[2] === "down" ? await migrateDown(db, Number(process.argv[3] ?? 1)) : await migrateUp(db);
  console.log(`${process.argv[2] === "down" ? "reverted" : "applied"}: ${dir.join(", ") || "nothing"}`);
  await db.close();
}
