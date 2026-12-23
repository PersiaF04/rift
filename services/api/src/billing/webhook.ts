import { createHmac, timingSafeEqual } from 'node:crypto';
import { stripeSubscriptionToEvent, isStripeSubscriptionEvent } from './stripe-events.ts';
import { BillingError, ingestSubscriptionEvent, type SubscriptionDeps } from './subscriptions.ts';
import { orderSubscriptionEvent, subscriptionKey, type SubscriptionGuard, type SubscriptionOwner } from './ordering.ts';

export type EntitlementAction = { eventId: string; playerId: string; kind: 'grant' | 'revoke'; subscriptionId: string | null; occurredAt: number };
export type ApplyStatus = 'applied' | 'duplicate' | 'stale' | 'conflict';
export interface WebhookStore {
  /**
   * In one transaction: dedupe on eventId (unique PK), lock the subscription row
   * (SELECT ... FOR UPDATE), run orderSubscriptionEvent, then apply() and advance last_event_at.
   * 'stale' records the event without applying; 'conflict' rolls back and records nothing.
   */
  applyOnce(eventId: string, eventType: string, apply: () => Promise<void>, guard?: SubscriptionGuard): Promise<ApplyStatus>;
}
export type WebhookDeps = {
  webhookSecret: string; store: WebhookStore; onEntitlement: (action: EntitlementAction) => Promise<void>;
  nowSec?: () => number; toleranceSec?: number;
  /** When set, customer.subscription.* goes through the shared reducer and checkout grants are bypassed. */
  subscriptions?: SubscriptionDeps; graceMs?: number;
};
export type WebhookResult =
  | { ok: true; status: 'applied' | 'duplicate' | 'stale' | 'ignored'; eventId: string }
  | { ok: false; reason: 'invalid_signature' | 'invalid_payload' | 'live_mode_rejected' | 'receipt_owned_by_another_player' };

const WEBHOOK_SECRET = /^whsec_[A-Za-z0-9_]+$/;
/** The `t=` timestamp and every non-empty `v1=` signature from a Stripe-Signature header. */
function parseSignatureHeader(header: string): { ts: string | undefined; sigs: string[] } {
  let ts: string | undefined;
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const eq = part.indexOf('='), k = part.slice(0, eq).trim(), v = part.slice(eq + 1).trim();
    if (k === 't' && v) ts = v;
    if (k === 'v1' && v) sigs.push(v);
  }
  return { ts, sigs };
}

export function verifyStripeSignature(rawBody: string, header: string | undefined, secret: string, nowSec: number, toleranceSec = 300): boolean {
  if (!header || !WEBHOOK_SECRET.test(secret)) return false;
  const { ts, sigs } = parseSignatureHeader(header);
  if (!ts || !/^\d+$/.test(ts) || !sigs.length || Math.abs(nowSec - Number(ts)) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest();
  return sigs.some((hex) => /^[0-9a-f]{64}$/i.test(hex) && timingSafeEqual(Buffer.from(hex, 'hex'), expected));
}

/** In-memory fake: one global lock stands in for the row lock + unique constraints. */
export function createMemoryWebhookStore(): WebhookStore {
  const seen = new Set<string>(), owners = new Map<string, SubscriptionOwner>();
  let tail: Promise<unknown> = Promise.resolve();
  const run = async (eventId: string, apply: () => Promise<void>, guard?: SubscriptionGuard): Promise<ApplyStatus> => {
    if (seen.has(eventId)) return 'duplicate';
    const decision = guard ? orderSubscriptionEvent(owners.get(subscriptionKey(guard)) ?? null, guard) : 'apply';
    if (decision === 'conflict') return 'conflict';
    if (decision === 'stale') { seen.add(eventId); return 'stale'; }
    await apply();
    seen.add(eventId);
    if (guard) owners.set(subscriptionKey(guard), { playerId: guard.playerId, lastEventAt: guard.occurredAt });
    return 'applied';
  };
  return {
    applyOnce(eventId, _eventType, apply, guard) {
      const result = tail.then(() => run(eventId, apply, guard));
      tail = result.catch(() => undefined);
      return result;
    },
  };
}

type StripeEvent = { id?: string; type?: string; created?: number; livemode?: boolean; data?: { object?: { id?: string; status?: string; cancel_at_period_end?: boolean; current_period_start?: number; current_period_end?: number; items?: { data?: { current_period_end?: number; current_period_start?: number }[] }; client_reference_id?: string; subscription?: string; payment_status?: string; metadata?: Record<string, string> } } };
type Rejected = Extract<WebhookResult, { ok: false }>;
type VerifiedEvent = StripeEvent & { id: string; type: string; created: number };

/** A test-mode event with id, type and integer created, or the rejection to return. */
function parseEvent(rawBody: string): VerifiedEvent | Rejected {
  let event: StripeEvent;
  try { event = JSON.parse(rawBody) as StripeEvent; } catch { return { ok: false, reason: 'invalid_payload' }; }
  if (!event.id || !event.type || !Number.isInteger(event.created)) return { ok: false, reason: 'invalid_payload' };
  if (event.livemode !== false) return { ok: false, reason: 'live_mode_rejected' };
  return event as VerifiedEvent;
}

/** Paid checkouts grant, a deleted subscription revokes, everything else is ignored. */
function checkoutKind(event: VerifiedEvent): EntitlementAction['kind'] | null {
  const paid = event.data?.object?.payment_status !== 'unpaid';
  if ((event.type === 'checkout.session.completed' && paid) || event.type === 'checkout.session.async_payment_succeeded') return 'grant';
  return event.type === 'customer.subscription.deleted' ? 'revoke' : null;
}

/** The player the event is for and the subscription it concerns (checkout sessions name it in `subscription`). */
function checkoutTarget(event: VerifiedEvent): { playerId: string | undefined; subscriptionId: string | null } {
  const obj = event.data?.object;
  const playerId = obj?.client_reference_id ?? obj?.metadata?.player_id;
  const subscriptionId = typeof obj?.subscription === 'string' ? obj.subscription : (obj?.id ?? null);
  return { playerId, subscriptionId };
}

export async function handleStripeWebhook(deps: WebhookDeps, rawBody: string, sigHeader: string | undefined): Promise<WebhookResult> {
  const nowSec = (deps.nowSec ?? (() => Math.floor(Date.now() / 1000)))();
  if (!verifyStripeSignature(rawBody, sigHeader, deps.webhookSecret, nowSec, deps.toleranceSec)) return { ok: false, reason: 'invalid_signature' };
  const event = parseEvent(rawBody);
  if ('ok' in event) return event;
  if (deps.subscriptions) return handleSubscriptionEvent(deps, deps.subscriptions, event);
  return handleCheckoutEvent(deps, event);
}

async function handleCheckoutEvent(deps: WebhookDeps, event: VerifiedEvent): Promise<WebhookResult> {
  const { playerId, subscriptionId } = checkoutTarget(event);
  const kind = checkoutKind(event);
  if (!kind || !playerId) return { ok: true, status: 'ignored', eventId: event.id };
  const occurredAt = event.created;
  const guard = subscriptionId ? { provider: 'stripe' as const, originalTransactionId: subscriptionId, playerId, occurredAt } : undefined;
  const status = await deps.store.applyOnce(event.id, event.type, () => deps.onEntitlement({ eventId: event.id, playerId, kind, subscriptionId, occurredAt }), guard);
  if (status === 'conflict') return { ok: false, reason: 'receipt_owned_by_another_player' };
  return { ok: true, status, eventId: event.id };
}

async function handleSubscriptionEvent(deps: WebhookDeps, subs: SubscriptionDeps, event: StripeEvent): Promise<WebhookResult> {
  const eventId = event.id!;
  if (!isStripeSubscriptionEvent(event.type)) return { ok: true, status: 'ignored', eventId };
  try {
    const mapped = stripeSubscriptionToEvent(event, { graceMs: deps.graceMs });
    if (!mapped) return { ok: true, status: 'ignored', eventId };
    return { ok: true, status: (await ingestSubscriptionEvent(subs, mapped)).status, eventId };
  } catch (err) {
    if (err instanceof BillingError && err.code === 'invalid_event') return { ok: false, reason: 'invalid_payload' };
    if (err instanceof BillingError && err.code === 'receipt_owned_by_another_player') return { ok: false, reason: 'receipt_owned_by_another_player' };
    throw err;
  }
}
