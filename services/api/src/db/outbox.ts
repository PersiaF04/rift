import { randomUUID } from 'node:crypto';
import type { Isolation } from './ports.ts';

export type OutboxRow = { id: string; pos: number; type: string; payload: unknown; idempotencyKey: string };
export type DeadLetter = { consumer: string; pos: number; id?: string | undefined; error: string };
export interface OutboxTx {
  get<T = unknown>(key: string): T | undefined;
  put(key: string, value: unknown): void;
  append(input: { idempotencyKey: string; type: string; payload: unknown }): OutboxRow;
}

/** Transactional outbox store: domain effect + outbox row commit or roll back together. */
export function createMemoryOutbox(idGen: () => string = randomUUID) {
  let domain = new Map<string, unknown>();
  let rows: OutboxRow[] = [];
  let byKey = new Map<string, OutboxRow>();
  let nextPos = 1;
  let chain = Promise.resolve();
  const cursors = new Map<string, number>();
  const locks = new Set<string>();
  const stale = new Set<string>();
  const dead: DeadLetter[] = [];
  const isolations: Isolation[] = [];

  function tx<T>(fn: (t: OutboxTx) => Promise<T> | T, opts: { isolation: Isolation }): Promise<T> {
    const run = chain.then(async () => {
      const snap = { domain: new Map(domain), rows: [...rows], byKey: new Map(byKey), nextPos };
      const handle: OutboxTx = {
        get: <V = unknown>(k: string) => domain.get(k) as V | undefined,
        put: (k, v) => { domain.set(k, v); },
        append({ idempotencyKey, type, payload }) {
          if (byKey.has(idempotencyKey)) throw new Error(`unique violation: idempotency_key ${idempotencyKey}`);
          const row: OutboxRow = { id: idGen(), pos: nextPos++, type, payload, idempotencyKey };
          rows.push(row);
          byKey.set(idempotencyKey, row);
          return row;
        },
      };
      try {
        const out = await fn(handle);
        isolations.push(opts.isolation);
        return out;
      } catch (err) {
        ({ domain, rows, byKey, nextPos } = snap);
        throw err;
      }
    });
    chain = run.then(() => {}, () => {});
    return run;
  }

  return {
    tx,
    async withLock<T>(consumer: string, fn: () => Promise<T>): Promise<T | undefined> {
      if (locks.has(consumer)) return undefined;
      locks.add(consumer);
      try { return await fn(); } finally { locks.delete(consumer); }
    },
    async cursor(consumer: string) { return cursors.get(consumer) ?? 0; },
    async readAfter(after: number, limit: number) { return rows.filter((r) => r.pos > after).slice(0, limit); },
    async advance(consumer: string, pos: number) { cursors.set(consumer, pos); },
    async deadLetter(consumer: string, event: { pos: number; id?: string }, error: string) {
      dead.push({ consumer, pos: event.pos, id: event.id, error });
      stale.add(consumer);
      cursors.set(consumer, event.pos);
    },
    async resetCursor(consumer: string) { cursors.set(consumer, 0); stale.delete(consumer); },
    getDomain: <T = unknown>(k: string) => domain.get(k) as T | undefined,
    events: () => [...rows],
    deadLetters: () => [...dead],
    isStale: (consumer: string) => stale.has(consumer),
    isolations: () => [...isolations],
  };
}
