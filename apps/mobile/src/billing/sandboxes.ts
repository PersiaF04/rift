import type { ApiResult, IdempotencyKey } from '../api/types.ts';
import type { Entitlement, EntitlementClient, StoreAdapter, StoreKind, StoreProduct, StoreReceipt, StoreResult } from './types.ts';

export type SandboxScenario = 'normal' | 'unavailable' | 'offline' | 'cancelled_by_user' | 'empty_restore' | 'grace';

type StoreOptions = { scenario?: SandboxScenario; now?: () => string; initialReceipts?: StoreReceipt[] };

const storeConfig: Record<StoreKind, { productId: string; manageUrl: string }> = {
  storekit: { productId: 'rift.pro.monthly', manageUrl: 'https://apps.apple.com/account/subscriptions' },
  play: { productId: 'rift_pro_monthly', manageUrl: 'https://play.google.com/store/account/subscriptions' },
};

function createStoreSandbox(store: StoreKind, { scenario = 'normal', now = () => new Date().toISOString(), initialReceipts = [] }: StoreOptions = {}): StoreAdapter {
  const { productId, manageUrl } = storeConfig[store];
  const receipts: StoreReceipt[] = [...initialReceipts];
  let seq = 0;
  const product: StoreProduct = { id: productId, store, environment: 'sandbox', title: 'RIFT Pro', priceLabel: '$4.99 / month', trialDays: 7 };
  const fail = <T>(): StoreResult<T> | null =>
    scenario === 'offline' ? { ok: false, error: { kind: 'offline' } } : scenario === 'unavailable' ? { ok: false, error: { kind: 'unavailable' } } : null;

  return {
    store,
    environment: 'sandbox',
    async loadProducts() { return fail() ?? { ok: true, value: [product] }; },
    async purchase(id) {
      const err = fail<StoreReceipt>();
      if (err) return err;
      if (scenario === 'cancelled_by_user') return { ok: false, error: { kind: 'cancelled_by_user' } };
      const n = ++seq;
      const purchasedAt = now();
      const receipt: StoreReceipt = store === 'storekit'
        ? { store: 'storekit', environment: 'sandbox', productId: id, transactionId: `sk-tx-${n}`, originalTransactionId: `sk-orig-${n}`, purchasedAt }
        : { store: 'play', environment: 'sandbox', productId: id, purchaseToken: `gp-tok-${n}`, orderId: `GPA.0000-${n}`, purchasedAt };
      receipts.push(receipt);
      return { ok: true, value: receipt };
    },
    async restore() { return fail() ?? { ok: true, value: scenario === 'empty_restore' ? [] : [...receipts] }; },
    async openManageSubscription() { return fail() ?? { ok: true, value: { openedUrl: manageUrl } }; },
  };
}

export const createStoreKitSandbox = (options?: StoreOptions): StoreAdapter => createStoreSandbox('storekit', options);
export const createPlayBillingSandbox = (options?: StoreOptions): StoreAdapter => createStoreSandbox('play', options);

const freeEntitlement: Entitlement = { status: 'free', store: null, productId: null, renewsAt: null, graceUntil: null, cancelAtPeriodEnd: false, manageUrl: null };

export function createReplayEntitlementClient({ scenario = 'normal', now = () => '2026-12-21T15:00:00.000Z' }: { scenario?: SandboxScenario; now?: () => string } = {}): EntitlementClient {
  const applied = new Map<IdempotencyKey, ApiResult<Entitlement>>();
  let current: Entitlement = scenario === 'grace'
    ? { status: 'grace', store: 'storekit', productId: 'rift.pro.monthly', renewsAt: null, graceUntil: '2026-12-28T15:00:00.000Z', cancelAtPeriodEnd: false, manageUrl: storeConfig.storekit.manageUrl }
    : freeEntitlement;

  const reply = (next: () => Entitlement): ApiResult<Entitlement> =>
    scenario === 'offline' ? { ok: false, error: { kind: 'offline' } }
      : scenario === 'unavailable' ? { ok: false, error: { kind: 'unavailable' } }
        : { ok: true, value: (current = next()) };

  const once = (key: IdempotencyKey, next: () => Entitlement): ApiResult<Entitlement> => {
    const seen = applied.get(key);
    if (seen) return seen;
    const res = reply(next);
    if (res.ok) applied.set(key, res);
    return res;
  };

  const activate = (r: StoreReceipt): Entitlement => ({
    status: 'active', store: r.store, productId: r.productId, renewsAt: now(),
    graceUntil: null, cancelAtPeriodEnd: false, manageUrl: storeConfig[r.store].manageUrl,
  });

  return {
    async getEntitlement() { return reply(() => current); },
    async syncPurchase(receipt, key) { return once(key, () => activate(receipt)); },
    async restorePurchases(receipts, key) { return once(key, () => (receipts.length ? activate(receipts[receipts.length - 1]) : current)); },
    async cancelSubscription(store, key) {
      if (current.status === 'free' || current.status === 'expired') return { ok: false, error: { kind: 'not_found' } };
      return once(key, () => ({ ...current, status: 'cancelled', store, cancelAtPeriodEnd: true, manageUrl: storeConfig[store].manageUrl }));
    },
  };
}
