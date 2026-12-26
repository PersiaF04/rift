import { AsyncLocalStorage } from 'node:async_hooks';
import type { Db, Queryable } from './db/ports.ts';
import { onlyRow } from './db/rows.ts';

export type IdempotentResult<T> = { response: T; replayed: boolean };

/**
 * Inserts (scope, key) and runs `effect` in one transaction. A repeat or concurrent retry
 * waits on the uncommitted key row and replays the stored response; a failed effect rolls back.
 */
export async function withIdempotency<T>(
  db: Db, scope: string, key: string, effect: (tx: Queryable) => Promise<T>,
): Promise<IdempotentResult<T>> {
  return db.tx(async (tx) => {
    const ins = await tx.query('INSERT INTO idempotency_keys (scope, key) VALUES ($1, $2) ON CONFLICT DO NOTHING', [scope, key]);
    if ((ins.rowCount ?? 0) === 0) {
      const { rows } = await tx.query<{ response: T }>('SELECT response FROM idempotency_keys WHERE scope = $1 AND key = $2', [scope, key]);
      return { response: onlyRow(rows, 'idempotency replay').response, replayed: true };
    }
    const response = await effect(tx);
    await tx.query('UPDATE idempotency_keys SET response = $3 WHERE scope = $1 AND key = $2', [scope, key, JSON.stringify(response ?? null)]);
    return { response, replayed: false };
  });
}

const current = new AsyncLocalStorage<Queryable>();

/** The router's idempotency port on Postgres: key row and effect commit together. */
export const dbIdempotency = (db: Db) =>
  <T>(scope: string, key: string, effect: () => Promise<T>) => withIdempotency(db, scope, key, (tx) => current.run(tx, effect));

/**
 * `db`, except that inside a `dbIdempotency` effect it runs on that effect's transaction: the key, the stored reply
 * and the effect commit together on one connection, so a full pool can't deadlock on a second checkout. A store that
 * needs SERIALIZABLE inside a keyed route is refused rather than run at READ COMMITTED.
 */
export function inIdempotentTx(db: Db): Db {
  return {
    query: (sql, params) => (current.getStore() ?? db).query(sql, params),
    tx: (fn, opts) => {
      const tx = current.getStore();
      if (!tx) return db.tx(fn, opts);
      // The keyed transaction is READ COMMITTED; joining it would silently drop a stricter level a race relies on.
      if (opts?.isolation && opts.isolation !== 'READ COMMITTED') {
        return Promise.reject(new Error(`a ${opts.isolation} transaction can't join the idempotency key's READ COMMITTED transaction`));
      }
      return fn(tx);
    },
  };
}
