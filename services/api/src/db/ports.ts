export type Row = Record<string, unknown>;
export type Isolation = 'READ COMMITTED' | 'REPEATABLE READ' | 'SERIALIZABLE';

export interface Queryable {
  query<R extends Row = Row>(sql: string, params?: unknown[]): Promise<{ rows: R[]; rowCount?: number }>;
}

/** Database port. Business code depends on this, never on `pg`, so tests can use fakes. */
export interface Db extends Queryable {
  tx<T>(fn: (tx: Queryable) => Promise<T>, opts?: { isolation?: Isolation }): Promise<T>;
}
