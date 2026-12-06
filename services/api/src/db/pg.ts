import pg from "pg";
import type { Db, Isolation, Queryable } from "./ports.ts";

const RETRYABLE = new Set(["40001", "40P01"]);
const MAX_ATTEMPTS = 5;

export interface PgDb extends Db {
  close(): Promise<void>;
}

/** `schema` pins search_path; tests use one schema each. */
export function createPgDb(connectionString: string, opts: { schema?: string; max?: number } = {}): PgDb {
  const options = opts.schema ? `-c search_path=${opts.schema}` : undefined;
  const pool = new pg.Pool({ connectionString, max: opts.max ?? 10, options });
  const wrap = (c: pg.Pool | pg.PoolClient): Queryable => ({
    async query(sql, params) {
      const r = await c.query(sql, params as unknown[]);
      return { rows: r.rows, rowCount: r.rowCount ?? 0 } as never;
    },
  });
  const once = async <T>(fn: (q: Queryable) => Promise<T>, isolation: Isolation): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
      const out = await fn(wrap(client));
      await client.query("COMMIT");
      return out;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  };
  return {
    ...wrap(pool),
    async tx(fn, o = {}) {
      for (let attempt = 1; ; attempt++) {
        try {
          return await once(fn, o.isolation ?? "READ COMMITTED");
        } catch (err) {
          const code = (err as { code?: string }).code;
          if (attempt >= MAX_ATTEMPTS || !code || !RETRYABLE.has(code)) throw err;
        }
      }
    },
    close: () => pool.end(),
  };
}
