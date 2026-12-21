import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createPgDb } from '../../services/api/src/db/pg.ts';

const SCHEMA_SQL = readFileSync(new URL('../../services/api/db/households.sql', import.meta.url), 'utf8');
export const DB_URL = process.env.DATABASE_URL ?? '';
export const skip = DB_URL ? false : (process.env.CI ? (() => { throw new Error('DATABASE_URL is required in CI'); })() : 'DATABASE_URL not set');

export async function freshDb() {
  const schema = `t_${randomBytes(6).toString('hex')}`;
  const admin = createPgDb(DB_URL, { max: 2 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = createPgDb(DB_URL, { schema, max: 6 });
  await db.query(SCHEMA_SQL);
  return {
    db,
    async done() {
      await db.close();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.close();
    },
  };
}
