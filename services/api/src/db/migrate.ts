import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { Db, Isolation, Queryable } from './ports.ts';

export const MIGRATION_LOCK_KEY = 20261221;
export const DEFAULT_MIGRATIONS_DIR = fileURLToPath(new URL('../../db', import.meta.url));
export interface MigrationFile { name: string; sql: string; checksum: string }
export interface MigrationResult { applied: string[]; skipped: string[] }
export interface ClosableDb extends Db { close(): Promise<void> }
export async function loadMigrations(dir = DEFAULT_MIGRATIONS_DIR): Promise<MigrationFile[]> {
  const names = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  return Promise.all(names.map(async (name) => {
    const sql = await readFile(join(dir, name), 'utf8');
    return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
  }));
}
/** Applies pending SQL migrations under pg_advisory_xact_lock (READ COMMITTED so post-lock reads see latest commits). */
export async function runMigrations(db: Db, migrations?: MigrationFile[], dir?: string): Promise<MigrationResult> {
  const files = migrations ?? await loadMigrations(dir);
  const applied: string[] = [], skipped: string[] = [];
  await db.tx(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_KEY]);
    await tx.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    const { rows } = await tx.query('SELECT name, checksum FROM schema_migrations');
    const done = new Map(rows.map((r) => [String(r.name), String(r.checksum)]));
    for (const m of files) {
      const prev = done.get(m.name);
      if (prev !== undefined) {
        if (prev !== m.checksum) throw new Error(`migration checksum mismatch: ${m.name}`);
        skipped.push(m.name);
        continue;
      }
      await tx.query(m.sql);
      await tx.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [m.name, m.checksum]);
      applied.push(m.name);
    }
  }, { isolation: 'READ COMMITTED' });
  return { applied, skipped };
}

export function openPgDb(connectionString: string): ClosableDb {
  if (!connectionString.trim()) throw new Error('DATABASE_URL is required');
  const pool = new pg.Pool({ connectionString });
  const wrap = (c: pg.Pool | pg.PoolClient): Queryable => ({ query: async (sql, p) => ({ rows: (await c.query(sql, p)).rows }) });
  return {
    ...wrap(pool),
    async tx(fn, o: { isolation?: Isolation } = {}) {
      const client = await pool.connect();
      try {
        await client.query(`BEGIN ISOLATION LEVEL ${o.isolation ?? 'READ COMMITTED'}`);
        const out = await fn(wrap(client));
        await client.query('COMMIT');
        return out;
      } catch (err) { await client.query('ROLLBACK').catch(() => {}); throw err; }
      finally { client.release(); }
    },
    close: () => pool.end(),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = openPgDb(process.env.DATABASE_URL ?? '');
  try { console.log(JSON.stringify(await runMigrations(db))); } finally { await db.close(); }
}
