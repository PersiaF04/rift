import { createHmac, timingSafeEqual } from 'node:crypto';

export type EntitlementAction = { eventId: string; playerId: string; kind: 'grant' | 'revoke'; subscriptionId: string | null };
export interface WebhookStore {
  /** Atomically deduplicates on eventId in the same transaction as apply(). */
  applyOnce(eventId: string, eventType: string, apply: () => Promise<void>): Promise<'applied' | 'duplicate'>;
}
export type WebhookDeps = {
  webhookSecret: string; store: WebhookStore; onEntitlement: (action: EntitlementAction) => Promise<void>;
  nowSec?: () => number; toleranceSec?: number;
};
export type WebhookResult =
  | { ok: true; status: 'applied' | 'duplicate' | 'ignored'; eventId: string }
  | { ok: false; reason: 'invalid_signature' | 'invalid_payload' | 'live_mode_rejected' };

const WEBHOOK_SECRET = /^whsec_[A-Za-z0-9_]+$/;
export function verifyStripeSignature(rawBody: string, header: string | undefined, secret: string, nowSec: number, toleranceSec = 300): boolean {
  if (!header || !WEBHOOK_SECRET.test(secret)) return false;
  let ts: string | undefined;
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const eq = part.indexOf('='), k = part.slice(0, eq).trim(), v = part.slice(eq + 1).trim();
    if (k === 't' && v) ts = v;
    if (k === 'v1' && v) sigs.push(v);
  }
  if (!ts || !/^\d+$/.test(ts) || !sigs.length || Math.abs(nowSec - Number(ts)) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest();
  return sigs.some((hex) => /^[0-9a-f]{64}$/i.test(hex) && timingSafeEqual(Buffer.from(hex, 'hex'), expected));
}

export function createMemoryWebhookStore(): WebhookStore {
  const seen = new Set<string>(), inflight = new Map<string, Promise<void>>();
  return {
    async applyOnce(eventId, _eventType, apply) {
      while (inflight.has(eventId)) await inflight.get(eventId);
      if (seen.has(eventId)) return 'duplicate';
      let release!: () => void;
      inflight.set(eventId, new Promise<void>((r) => { release = r; }));
      try { await apply(); seen.add(eventId); return 'applied'; }
      finally { inflight.delete(eventId); release(); }
    },
  };
}

type StripeEvent = { id?: string; type?: string; livemode?: boolean; data?: { object?: { id?: string; client_reference_id?: string; subscription?: string; payment_status?: string; metadata?: Record<string, string> } } };
export async function handleStripeWebhook(deps: WebhookDeps, rawBody: string, sigHeader: string | undefined): Promise<WebhookResult> {
  const nowSec = (deps.nowSec ?? (() => Math.floor(Date.now() / 1000)))();
  if (!verifyStripeSignature(rawBody, sigHeader, deps.webhookSecret, nowSec, deps.toleranceSec)) return { ok: false, reason: 'invalid_signature' };
  let event: StripeEvent;
  try { event = JSON.parse(rawBody) as StripeEvent; } catch { return { ok: false, reason: 'invalid_payload' }; }
  if (!event.id || !event.type) return { ok: false, reason: 'invalid_payload' };
  if (event.livemode !== false) return { ok: false, reason: 'live_mode_rejected' };
  const obj = event.data?.object, playerId = obj?.client_reference_id ?? obj?.metadata?.player_id;
  const kind = (event.type === 'checkout.session.completed' && obj?.payment_status !== 'unpaid') || event.type === 'checkout.session.async_payment_succeeded' ? 'grant'
    : event.type === 'customer.subscription.deleted' ? 'revoke' : null;
  if (!kind || !playerId) return { ok: true, status: 'ignored', eventId: event.id };
  const subscriptionId = typeof obj?.subscription === 'string' ? obj.subscription : (obj?.id ?? null);
  const status = await deps.store.applyOnce(event.id, event.type, () => deps.onEntitlement({ eventId: event.id!, playerId, kind, subscriptionId }));
  return { ok: true, status, eventId: event.id };
}
