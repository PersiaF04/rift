import type { ApiError, ApiResult, IdempotencyKey } from '../api/types.ts';

export type StoreKind = 'storekit' | 'play';
export type StoreEnvironment = 'sandbox';
export type EntitlementStatus = 'free' | 'trial' | 'active' | 'grace' | 'cancelled' | 'expired';

export type StoreProduct = {
  id: string; store: StoreKind; environment: StoreEnvironment;
  title: string; priceLabel: string; trialDays: number;
};

export type StoreReceipt =
  | { store: 'storekit'; environment: StoreEnvironment; productId: string; transactionId: string; originalTransactionId: string; purchasedAt: string }
  | { store: 'play'; environment: StoreEnvironment; productId: string; purchaseToken: string; orderId: string; purchasedAt: string };

export type Entitlement = {
  status: EntitlementStatus; store: StoreKind | 'stripe' | null; productId: string | null;
  renewsAt: string | null; graceUntil: string | null; cancelAtPeriodEnd: boolean; manageUrl: string | null;
};

export type StoreError = { kind: 'offline' } | { kind: 'unavailable' } | { kind: 'cancelled_by_user' };
export type StoreResult<T> = { ok: true; value: T } | { ok: false; error: StoreError };
export type BillingError = ApiError | StoreError;
export type BillingResult<T> = { ok: true; value: T } | { ok: false; error: BillingError };

export type BillingRecord = {
  action: 'purchase' | 'restore' | 'cancel'; store: StoreKind; environment: StoreEnvironment;
  at: string; idempotencyKey: IdempotencyKey; receiptCount: number; entitlementStatus: EntitlementStatus;
};

export interface StoreAdapter {
  readonly store: StoreKind;
  readonly environment: StoreEnvironment;
  loadProducts(): Promise<StoreResult<StoreProduct[]>>;
  purchase(productId: string): Promise<StoreResult<StoreReceipt>>;
  restore(): Promise<StoreResult<StoreReceipt[]>>;
  openManageSubscription(): Promise<StoreResult<{ openedUrl: string }>>;
}

export interface EntitlementClient {
  getEntitlement(): Promise<ApiResult<Entitlement>>;
  syncPurchase(receipt: StoreReceipt, key: IdempotencyKey): Promise<ApiResult<Entitlement>>;
  restorePurchases(receipts: readonly StoreReceipt[], key: IdempotencyKey): Promise<ApiResult<Entitlement>>;
  cancelSubscription(store: StoreKind, key: IdempotencyKey): Promise<ApiResult<Entitlement>>;
}
