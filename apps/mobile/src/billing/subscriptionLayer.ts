import type { IdempotencyKey } from '../api/types.ts';
import type { BillingRecord, BillingResult, Entitlement, EntitlementClient, StoreAdapter, StoreProduct, StoreReceipt } from './types.ts';

type Options = { store: StoreAdapter; entitlements: EntitlementClient; newKey: () => IdempotencyKey; now?: () => string };

export type BillingSnapshot = { products: StoreProduct[]; entitlement: Entitlement };
export type RestoreOutcome = { restored: boolean; entitlement: Entitlement };
export type CancelOutcome = { entitlement: Entitlement; openedUrl: string };

export interface SubscriptionLayer {
  readonly store: StoreAdapter['store'];
  load(): Promise<BillingResult<BillingSnapshot>>;
  purchase(productId: string, key?: IdempotencyKey): Promise<BillingResult<Entitlement>>;
  restore(key?: IdempotencyKey): Promise<BillingResult<RestoreOutcome>>;
  cancel(key?: IdempotencyKey): Promise<BillingResult<CancelOutcome>>;
  records(): readonly BillingRecord[];
}

// Single subscription layer wiring StoreKit or Play Billing sandboxes to server entitlements.
// Idempotency keys start at the client action and are reused on retries so purchases, restores
// and cancellations never double-apply.
export function createSubscriptionLayer({ store, entitlements, newKey, now = () => new Date().toISOString() }: Options): SubscriptionLayer {
  const log: BillingRecord[] = [];
  const pendingReceipts = new Map<IdempotencyKey, StoreReceipt>();
  const completedPurchases = new Map<IdempotencyKey, BillingResult<Entitlement>>();
  const record = (action: BillingRecord['action'], idempotencyKey: IdempotencyKey, receiptCount: number, entitlementStatus: Entitlement['status']) =>
    log.push({ action, store: store.store, environment: store.environment, at: now(), idempotencyKey, receiptCount, entitlementStatus });

  return {
    store: store.store,
    async load() {
      const [products, entitlement] = await Promise.all([store.loadProducts(), entitlements.getEntitlement()]);
      if (!products.ok) return products;
      if (!entitlement.ok) return entitlement;
      return { ok: true, value: { products: products.value, entitlement: entitlement.value } };
    },
    async purchase(productId, key = newKey()) {
      const done = completedPurchases.get(key);
      if (done) return done;
      let receipt = pendingReceipts.get(key);
      if (!receipt) {
        const bought = await store.purchase(productId);
        if (!bought.ok) return bought;
        receipt = bought.value;
        pendingReceipts.set(key, receipt);
      }
      const synced = await entitlements.syncPurchase(receipt, key);
      if (!synced.ok) return synced;
      pendingReceipts.delete(key);
      completedPurchases.set(key, synced);
      record('purchase', key, 1, synced.value.status);
      return synced;
    },
    async restore(key = newKey()) {
      const found = await store.restore();
      if (!found.ok) return found;
      const synced = await entitlements.restorePurchases(found.value, key);
      if (!synced.ok) return synced;
      record('restore', key, found.value.length, synced.value.status);
      return { ok: true, value: { restored: found.value.length > 0 && synced.value.status !== 'free', entitlement: synced.value } };
    },
    async cancel(key = newKey()) {
      const cancelled = await entitlements.cancelSubscription(store.store, key);
      if (!cancelled.ok) return cancelled;
      const managed = await store.openManageSubscription();
      if (!managed.ok) return managed;
      record('cancel', key, 0, cancelled.value.status);
      return { ok: true, value: { entitlement: cancelled.value, openedUrl: managed.value.openedUrl } };
    },
    records: () => [...log],
  };
}
