import { randomBytes } from 'node:crypto';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import { runMigrations } from '../../services/api/src/db/migrate.ts';

export const DB_URL = process.env.DATABASE_URL ?? '';
export const skip = DB_URL ? false : (process.env.CI ? (() => { throw new Error('DATABASE_URL is required in CI'); })() : 'DATABASE_URL not set');

/** An isolated schema with every migration applied, as deploys run them (pass migrate: false for an empty one). */
export async function freshDb({ migrate = true } = {}) {
  const schema = `t_${randomBytes(6).toString('hex')}`;
  const admin = createPgDb(DB_URL, { max: 2 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = createPgDb(DB_URL, { schema, max: 6 });
  if (migrate) await runMigrations(db);
  return {
    db,
    schema,
    async done() {
      await db.close();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.close();
    },
  };
}
