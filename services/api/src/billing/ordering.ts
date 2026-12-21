import type { BillingProvider } from './entitlement.ts';

/** Identity and time of one store event for a subscription (Stripe sub id, Apple original_transaction_id, Play purchase token). */
export type SubscriptionGuard = Readonly<{
  provider: BillingProvider; originalTransactionId: string; playerId: string; occurredAt: number;
}>;
export type SubscriptionOwner = Readonly<{ playerId: string; lastEventAt: number }>;
export type OrderingDecision = 'apply' | 'stale' | 'conflict';

/**
 * Pure gate run under the subscription row lock: one player per store subscription,
 * and an event older than the last applied one never overwrites newer state.
 */
export function orderSubscriptionEvent(current: SubscriptionOwner | null, guard: SubscriptionGuard): OrderingDecision {
  if (!current) return 'apply';
  if (current.playerId !== guard.playerId) return 'conflict';
  return guard.occurredAt < current.lastEventAt ? 'stale' : 'apply';
}

export const subscriptionKey = (g: Pick<SubscriptionGuard, 'provider' | 'originalTransactionId'>): string =>
  `${g.provider}:${g.originalTransactionId}`;
