export type BillingProvider = 'stripe' | 'storekit' | 'play_billing';
export type EntitlementTier = 'free' | 'paid';
export type SubscriptionState =
  | 'trialing' | 'active' | 'grace_period' | 'billing_retry' | 'canceled' | 'expired' | 'revoked';
export type SubscriptionEventKind =
  | 'trial_started' | 'purchased' | 'renewed' | 'entered_grace'
  | 'billing_retry' | 'canceled' | 'expired' | 'revoked' | 'restored';

export type EntitlementFeatures = Readonly<{
  ledgerWebtoon: boolean;
  maxHouseholds: number | null;
  rankTrialsHistory: boolean;
  advancedStats: boolean;
}>;

export type SubscriptionRecord = Readonly<{
  provider: BillingProvider;
  originalTransactionId: string;
  playerId: string;
  state: SubscriptionState;
  currentPeriodEnd: number;
  graceEndsAt: number | null;
  lastEventAt: number;
  lastEventId: string;
}>;

export type SubscriptionEvent = Readonly<{
  eventId: string;
  provider: BillingProvider;
  originalTransactionId: string;
  playerId: string;
  kind: SubscriptionEventKind;
  occurredAt: number;
  currentPeriodEnd: number;
  graceEndsAt?: number | null;
}>;

export type Entitlement = Readonly<{
  tier: EntitlementTier;
  active: boolean;
  state: SubscriptionState | 'none';
  provider: BillingProvider | null;
  expiresAt: number | null;
  inGracePeriod: boolean;
  features: EntitlementFeatures;
}>;

export const FREE_FEATURES: EntitlementFeatures = Object.freeze({
  ledgerWebtoon: false, maxHouseholds: 1, rankTrialsHistory: false, advancedStats: false,
});

export const PAID_FEATURES: EntitlementFeatures = Object.freeze({
  ledgerWebtoon: true, maxHouseholds: null, rankTrialsHistory: true, advancedStats: true,
});

const EVENT_TO_STATE: Readonly<Record<SubscriptionEventKind, SubscriptionState>> = {
  trial_started: 'trialing', purchased: 'active', renewed: 'active', restored: 'active',
  entered_grace: 'grace_period', billing_retry: 'billing_retry',
  canceled: 'canceled', expired: 'expired', revoked: 'revoked',
};

const REACTIVATING_EVENTS: ReadonlySet<SubscriptionEventKind> = new Set([
  'trial_started', 'purchased', 'renewed',
]);

function assertSameSubscription(current: SubscriptionRecord, event: SubscriptionEvent): void {
  if (current.provider !== event.provider || current.originalTransactionId !== event.originalTransactionId) {
    throw new Error('subscription_identity_mismatch');
  }
  if (current.playerId !== event.playerId) throw new Error('receipt_owned_by_another_player');
}

/** Duplicate or stale events, and non-purchase events on a revoked record, change nothing. */
function isIgnored(current: SubscriptionRecord, event: SubscriptionEvent): boolean {
  if (event.eventId === current.lastEventId || event.occurredAt < current.lastEventAt) return true;
  return current.state === 'revoked' && !REACTIVATING_EVENTS.has(event.kind);
}

/** Monotonic reducer: ignores duplicate/stale events, keeps revoked terminal against non-purchase events, and rejects cross-player receipt takeover. */
export function applySubscriptionEvent(
  current: SubscriptionRecord | null,
  event: SubscriptionEvent,
): { record: SubscriptionRecord; applied: boolean } {
  if (current) {
    assertSameSubscription(current, event);
    if (isIgnored(current, event)) return { record: current, applied: false };
  }
  const state = EVENT_TO_STATE[event.kind];
  const graceEndsAt = state === 'grace_period' ? (event.graceEndsAt ?? null) : null;
  return {
    applied: true,
    record: {
      provider: event.provider, originalTransactionId: event.originalTransactionId,
      playerId: event.playerId, state, currentPeriodEnd: event.currentPeriodEnd,
      graceEndsAt, lastEventAt: event.occurredAt, lastEventId: event.eventId,
    },
  };
}

function grantFor(sub: SubscriptionRecord, now: number): { expiresAt: number; inGrace: boolean } | null {
  if (sub.state === 'trialing' || sub.state === 'active' || sub.state === 'canceled') {
    return sub.currentPeriodEnd > now ? { expiresAt: sub.currentPeriodEnd, inGrace: false } : null;
  }
  if (sub.state === 'grace_period') {
    return sub.graceEndsAt !== null && sub.graceEndsAt > now ? { expiresAt: sub.graceEndsAt, inGrace: true } : null;
  }
  return null;
}

function isBetterGrant(
  grant: { expiresAt: number; inGrace: boolean },
  best: { expiresAt: number; inGrace: boolean } | null,
): boolean {
  if (!best) return true;
  if (best.inGrace !== grant.inGrace) return !grant.inGrace;
  return grant.expiresAt > best.expiresAt;
}

function freeState(latest: SubscriptionRecord | null): Entitlement['state'] {
  if (!latest) return 'none';
  return latest.state === 'revoked' || latest.state === 'billing_retry' ? latest.state : 'expired';
}

/** Resolves one server-side entitlement across Stripe, StoreKit and Play Billing subscriptions. */
export function resolveEntitlement(subscriptions: readonly SubscriptionRecord[], now: number): Entitlement {
  let best: { sub: SubscriptionRecord; expiresAt: number; inGrace: boolean } | null = null;
  for (const sub of subscriptions) {
    const grant = grantFor(sub, now);
    if (grant && isBetterGrant(grant, best)) best = { sub, ...grant };
  }
  if (best) {
    return {
      tier: 'paid', active: true, state: best.sub.state, provider: best.sub.provider,
      expiresAt: best.expiresAt, inGracePeriod: best.inGrace, features: PAID_FEATURES,
    };
  }
  const latest = subscriptions.reduce<SubscriptionRecord | null>(
    (acc, s) => (!acc || s.lastEventAt > acc.lastEventAt ? s : acc), null,
  );
  return {
    tier: 'free', active: false, state: freeState(latest), provider: latest?.provider ?? null,
    expiresAt: null, inGracePeriod: false, features: FREE_FEATURES,
  };
}
