import { randomUUID } from "node:crypto";
import pg from "pg";
import { createPgDb } from "../../services/api/src/db/pg.ts";
import { migrateUp } from "../../services/api/src/db/migrate.ts";

export const URL_ = process.env.RIFT_TEST_DATABASE_URL;
// In CI a missing database is a failure, never a skip.
if (!URL_ && process.env.CI) throw new Error("RIFT_TEST_DATABASE_URL must be set in CI");
export const skip = URL_ ? false : "SKIPPED: RIFT_TEST_DATABASE_URL is unset (not a pass; set it to run DB tests)";

/** Fresh schema per test; returns a Db pinned to it and a cleanup. */
export async function freshDb({ migrate = true } = {}) {
  const schema = `t_${randomUUID().replace(/-/g, "")}`;
  const admin = new pg.Client({ connectionString: URL_ });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = createPgDb(URL_, { schema });
  if (migrate) await migrateUp(db);
  return {
    db,
    schema,
    async done() {
      await db.close();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}
