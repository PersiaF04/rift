// I/O ports: business code depends on these, never on `pg`, so tests can use fakes.
export type Row = Record<string, unknown>;
export type Isolation = "READ COMMITTED" | "REPEATABLE READ" | "SERIALIZABLE";

export interface Queryable {
  query<R extends Row = Row>(sql: string, params?: unknown[]): Promise<{ rows: R[]; rowCount: number }>;
}

export interface Db extends Queryable {
  /** Runs `fn` in one transaction; retries on serialization failure or deadlock (40001/40P01). */
  tx<T>(fn: (q: Queryable) => Promise<T>, opts?: { isolation?: Isolation }): Promise<T>;
}
