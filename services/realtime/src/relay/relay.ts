// Outbox relay core (DDIA 12). Pure orchestration: the store and sinks are
// injected ports, so ordering, retry and restart are testable with fakes.
// Order is the outbox `pos`, which writers assign in their own transaction.

export interface OutboxEvent {
  pos: number;
  id?: string;
  type: string;
  payload: unknown;
  traceparent?: string;
}

export interface OutboxStore {
  /** Run `fn` holding the per-consumer lock; resolves undefined if another worker holds it. */
  withLock<T>(consumer: string, fn: () => Promise<T>): Promise<T | undefined>;
  /** Cursor for the consumer; 0 when it has never run. */
  cursor(consumer: string): Promise<number>;
  /** Events with pos > after, ascending by pos. */
  readAfter(after: number, limit: number): Promise<OutboxEvent[]>;
  /** Move the cursor to `pos`. */
  advance(consumer: string, pos: number): Promise<void>;
  /** One atomic step: record the event as dead, flag the affected state stale, advance the cursor. */
  deadLetter(consumer: string, event: OutboxEvent, error: string): Promise<void>;
}

/** Must be idempotent on event.pos: a crash after apply and before advance replays it. */
export interface Sink {
  apply(event: OutboxEvent): Promise<void>;
}

export interface RelayDeps {
  consumer: string;
  store: OutboxStore;
  sinks: Sink[];
  sleep?: (ms: number) => Promise<void>;
  batch?: number;
  maxAttempts?: number;
  idleMs?: number;
}

export interface Relay {
  /** Process one batch in pos order. Returns events handled, or 0 when idle or the lock is held elsewhere. */
  tick(): Promise<number>;
  run(signal: AbortSignal): Promise<void>;
}

export function createRelay(deps: RelayDeps): Relay {
  const { consumer, store, sinks } = deps;
  const batch = deps.batch ?? 100;
  const maxAttempts = deps.maxAttempts ?? 3;
  const idleMs = deps.idleMs ?? 200;
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));

  async function applyAll(event: OutboxEvent): Promise<string | null> {
    let last = '';
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        for (const sink of sinks) await sink.apply(event);
        return null;
      } catch (e) {
        last = e instanceof Error ? e.message : String(e);
      }
    }
    return last;
  }

  async function tick(): Promise<number> {
    const done = await store.withLock(consumer, async () => {
      const events = await store.readAfter(await store.cursor(consumer), batch);
      for (const event of events) {
        const failure = await applyAll(event);
        // Never skip silently: a failed event is durably dead-lettered before the cursor passes it.
        if (failure === null) await store.advance(consumer, event.pos);
        else await store.deadLetter(consumer, event, failure);
      }
      return events.length;
    });
    return done ?? 0;
  }

  async function run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) if ((await tick()) === 0) await sleep(idleMs);
  }

  return { tick, run };
}
