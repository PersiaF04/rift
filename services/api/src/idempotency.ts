import type { Db, Queryable } from "./db/ports.ts";

export type IdempotentResult<T> = { response: T; replayed: boolean };

/**
 * Inserts the (scope, key) row and runs `effect` in one transaction. A repeat key
 * (even a concurrent one: its INSERT waits for the first transaction) replays the stored
 * response; a failed effect rolls the key back so the client can retry.
 */
export async function withIdempotency<T>(
  db: Db,
  scope: string,
  key: string,
  effect: (tx: Queryable) => Promise<T>,
): Promise<IdempotentResult<T>> {
  return db.tx(async (tx) => {
    const ins = await tx.query("INSERT INTO idempotency_keys (scope, key) VALUES ($1, $2) ON CONFLICT DO NOTHING", [scope, key]);
    if (ins.rowCount === 0) {
      const { rows } = await tx.query<{ response: T }>("SELECT response FROM idempotency_keys WHERE scope = $1 AND key = $2", [scope, key]);
      return { response: rows[0].response, replayed: true };
    }
    const response = await effect(tx);
    await tx.query("UPDATE idempotency_keys SET response = $3 WHERE scope = $1 AND key = $2", [scope, key, JSON.stringify(response ?? null)]);
    return { response, replayed: false };
  });
}
