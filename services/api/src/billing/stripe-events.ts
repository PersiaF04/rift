import type { SubscriptionEvent, SubscriptionEventKind } from './entitlement.ts';
import { BillingError } from './subscriptions.ts';

type StripeSub = {
  id?: string; status?: string; cancel_at_period_end?: boolean;
  current_period_start?: number; current_period_end?: number;
  items?: { data?: { current_period_end?: number; current_period_start?: number }[] };
  metadata?: Record<string, string>;
};
export type StripeSubscriptionWebhook = { id?: string; type?: string; created?: number; data?: { object?: StripeSub } };

const SUBSCRIPTION_EVENTS = new Set(['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted']);
export const isStripeSubscriptionEvent = (type: string | undefined): boolean => !!type && SUBSCRIPTION_EVENTS.has(type);

function activeKind(type: string, sub: StripeSub): SubscriptionEventKind {
  if (sub.cancel_at_period_end) return 'canceled';
  return type === 'customer.subscription.created' ? 'purchased' : 'renewed';
}

function kindFor(type: string, sub: StripeSub, graceMs: number | undefined): SubscriptionEventKind | null {
  if (type === 'customer.subscription.deleted') return 'expired';
  switch (sub.status) {
    case 'trialing': return 'trial_started';
    case 'active': return activeKind(type, sub);
    case 'past_due': return graceMs === undefined ? 'billing_retry' : 'entered_grace';
    case 'unpaid': return 'billing_retry';
    case 'canceled': case 'paused': return 'expired';
    default: return null; // incomplete, incomplete_expired and unknown statuses never grant
  }
}

/** Period bounds in seconds; newer Stripe API versions carry them on the first item only. */
function periodOf(sub: StripeSub): { periodStart: number | undefined; periodEnd: number | undefined } {
  const item = sub.items?.data?.[0];
  return {
    periodStart: sub.current_period_start ?? item?.current_period_start,
    periodEnd: sub.current_period_end ?? item?.current_period_end,
  };
}

/** The fields every mapped event needs; any one missing makes the webhook invalid. */
function requiredIds(event: StripeSubscriptionWebhook, sub: StripeSub, periodEnd: number | undefined) {
  const playerId = sub.metadata?.player_id;
  if (!event.id || !sub.id || !playerId || !Number.isFinite(periodEnd) || !Number.isInteger(event.created)) throw new BillingError('invalid_event');
  return { eventId: event.id, subId: sub.id, playerId, created: event.created! };
}

function graceEnd(periodStart: number | undefined, graceMs: number): number {
  if (!Number.isFinite(periodStart)) throw new BillingError('invalid_event');
  return periodStart! * 1000 + graceMs;
}

/**
 * Maps a Stripe subscription webhook to the shared SubscriptionEvent, by status rather than event type.
 * Returns null for events that must not change entitlement. Times are milliseconds.
 * Grace is anchored to current_period_start so redelivered past_due events cannot extend it.
 */
export function stripeSubscriptionToEvent(event: StripeSubscriptionWebhook, opts: { graceMs?: number | undefined } = {}): SubscriptionEvent | null {
  if (!event.type || !isStripeSubscriptionEvent(event.type)) return null;
  const sub = event.data?.object;
  if (!sub) throw new BillingError('invalid_event');
  const kind = kindFor(event.type, sub, opts.graceMs);
  if (!kind) return null;
  const { periodStart, periodEnd } = periodOf(sub);
  const { eventId, subId, playerId, created } = requiredIds(event, sub, periodEnd);
  const graceEndsAt = kind === 'entered_grace' ? graceEnd(periodStart, opts.graceMs!) : undefined;
  return {
    eventId, provider: 'stripe', originalTransactionId: subId, playerId, kind,
    occurredAt: created * 1000, currentPeriodEnd: periodEnd! * 1000, ...(graceEndsAt === undefined ? {} : { graceEndsAt }),
  };
}
