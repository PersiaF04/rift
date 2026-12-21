import type { Isolation } from '../db/ports.ts';
import {
  applySubscriptionEvent, resolveEntitlement,
  type BillingProvider, type Entitlement, type SubscriptionEvent, type SubscriptionRecord,
} from './entitlement.ts';

/** Named isolation for event ingestion and restore races (DDIA 8); Postgres adds SELECT ... FOR UPDATE. */
export const SUBSCRIPTION_ISOLATION: Isolation = 'SERIALIZABLE';

export type BillingErrorCode = 'invalid_event' | 'invalid_receipt' | 'receipt_owned_by_another_player' | 'subscription_identity_mismatch';
export class BillingError extends Error {
  readonly code: BillingErrorCode;
  constructor(code: BillingErrorCode, message: string = code) { super(message); this.name = 'BillingError'; this.code = code; }
}

export interface SubscriptionTx {
  /** `SELECT ... FOR UPDATE` on UNIQUE (provider, original_transaction_id). */
  getSubscription(provider: BillingProvider, originalTransactionId: string): Promise<SubscriptionRecord | null>;
  listForPlayer(playerId: string): Promise<SubscriptionRecord[]>;
  /** `INSERT ... ON CONFLICT (provider, event_id) DO NOTHING`; false means the event was seen before. */
  recordEvent(event: SubscriptionEvent, receivedAt: number): Promise<boolean>;
  saveSubscription(record: SubscriptionRecord): Promise<void>;
}
export interface SubscriptionStore { tx<T>(fn: (tx: SubscriptionTx) => Promise<T>, opts: { isolation: Isolation }): Promise<T> }
export type SubscriptionDeps = { store: SubscriptionStore; now: () => number };
export type IngestResult = { status: 'applied' | 'duplicate' | 'stale'; record: SubscriptionRecord | null };
const key = (provider: string, id: string) => `${provider}\u0000${id}`;

/** In-memory fake: serialised transactions, snapshot/rollback, and both unique constraints enforced. */
export function createMemorySubscriptionStore(): SubscriptionStore & { lastIsolation: Isolation | null } {
  let subs = new Map<string, SubscriptionRecord>();
  let events = new Set<string>();
  let queue: Promise<unknown> = Promise.resolve();
  const store = {
    lastIsolation: null as Isolation | null,
    tx<T>(fn: (tx: SubscriptionTx) => Promise<T>, opts: { isolation: Isolation }): Promise<T> {
      const run = async () => {
        store.lastIsolation = opts.isolation;
        const s = new Map(subs), e = new Set(events);
        const out = await fn({
          async getSubscription(p, id) { return s.get(key(p, id)) ?? null; },
          async listForPlayer(playerId) { return [...s.values()].filter((r) => r.playerId === playerId); },
          async recordEvent(ev) { const k = key(ev.provider, ev.eventId); if (e.has(k)) return false; e.add(k); return true; },
          async saveSubscription(r) {
            const prev = s.get(key(r.provider, r.originalTransactionId));
            if (prev && prev.playerId !== r.playerId) throw new Error('unique violation: provider, original_transaction_id');
            s.set(key(r.provider, r.originalTransactionId), { ...r });
          },
        });
        subs = s; events = e; return out;
      };
      const res = queue.then(run, run);
      queue = res.catch(() => {});
      return res;
    },
  };
  return store;
}

function assertEvent(ev: SubscriptionEvent): void {
  const ok = [ev.eventId, ev.originalTransactionId, ev.playerId].every((v) => typeof v === 'string' && v.length > 0)
    && Number.isFinite(ev.occurredAt) && Number.isFinite(ev.currentPeriodEnd);
  if (!ok) throw new BillingError('invalid_event');
}

function toBillingError<T>(fn: () => T): T {
  try { return fn(); } catch (err) {
    const msg = (err as Error).message;
    throw msg === 'receipt_owned_by_another_player' || msg === 'subscription_identity_mismatch' ? new BillingError(msg) : err;
  }
}

/** Dedupes on (provider, event_id) in the same SERIALIZABLE transaction as the state change. */
export async function ingestSubscriptionEvent(deps: SubscriptionDeps, event: SubscriptionEvent): Promise<IngestResult> {
  assertEvent(event);
  return deps.store.tx(async (tx) => {
    const current = await tx.getSubscription(event.provider, event.originalTransactionId);
    const next = toBillingError(() => applySubscriptionEvent(current, event)); // ownership check before dedupe
    if (!(await tx.recordEvent(event, deps.now()))) return { status: 'duplicate', record: current };
    if (!next.applied) return { status: 'stale', record: current };
    await tx.saveSubscription(next.record);
    return { status: 'applied', record: next.record };
  }, { isolation: SUBSCRIPTION_ISOLATION });
}

/** Server-side entitlement for one player across every provider. */
export async function getPlayerEntitlement(deps: SubscriptionDeps, playerId: string): Promise<Entitlement> {
  const subs = await deps.store.tx((tx) => tx.listForPlayer(playerId), { isolation: 'READ COMMITTED' });
  return resolveEntitlement(subs, deps.now());
}
