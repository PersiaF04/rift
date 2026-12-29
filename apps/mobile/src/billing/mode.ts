// Which purchase path the paywall may offer. Only the replay backend has a store: its
// StoreKit sandbox and replay entitlements are fakes. Over HTTP a working offer would let
// Subscribe fake an active subscription, so the paywall shows the offer read-only until
// live billing (StoreKit / Play Billing) is wired (#517, #764).
export type BillingMode = 'sandbox' | 'read-only';

// `providers` is RIFT_PROVIDERS as selectProvider reads it: unset means http.
export const billingModeFor = (providers: string | undefined): BillingMode =>
  providers === 'replay' ? 'sandbox' : 'read-only';
