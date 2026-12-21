export type CheckoutRequest = { playerId: string; priceId: string; successUrl: string; cancelUrl: string; idempotencyKey: string };
export type CheckoutSession = { id: string; url: string; livemode: false };
export interface StripeClient { createCheckoutSession(req: CheckoutRequest): Promise<CheckoutSession>; }

const TEST_KEY = /^sk_test_[A-Za-z0-9_]+$/;
export function assertTestKey(key: string): void { if (!TEST_KEY.test(key)) throw new Error('Stripe test secret key required (sk_test_...)'); }
function validateRequest(req: CheckoutRequest): void {
  if (!req.playerId || !req.priceId || !req.idempotencyKey) throw new Error('missing checkout field');
  for (const u of [req.successUrl, req.cancelUrl]) if (!/^https?:$/.test(new URL(u).protocol)) throw new Error('invalid redirect url');
}

export function createStripeTestClient(apiKey: string, fetchImpl: typeof fetch = fetch): StripeClient {
  assertTestKey(apiKey);
  return {
    async createCheckoutSession(req) {
      validateRequest(req);
      const body = new URLSearchParams({
        mode: 'subscription', client_reference_id: req.playerId,
        'metadata[player_id]': req.playerId, 'subscription_data[metadata][player_id]': req.playerId,
        'line_items[0][price]': req.priceId, 'line_items[0][quantity]': '1',
        success_url: req.successUrl, cancel_url: req.cancelUrl,
      }).toString();
      const res = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST', body,
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/x-www-form-urlencoded', 'idempotency-key': req.idempotencyKey },
      });
      if (!res.ok) throw new Error(`stripe checkout failed: ${res.status}`);
      const data = (await res.json()) as { id: string; url: string; livemode?: boolean };
      if (data.livemode) throw new Error('live mode checkout session rejected');
      return { id: data.id, url: data.url, livemode: false };
    },
  };
}

export function createFakeStripeClient(apiKey = 'sk_test_fake'): StripeClient {
  assertTestKey(apiKey);
  const byKey = new Map<string, CheckoutSession>();
  let seq = 0;
  return {
    async createCheckoutSession(req) {
      validateRequest(req);
      const prev = byKey.get(req.idempotencyKey);
      if (prev) return prev;
      const id = `cs_test_${++seq}`;
      const session: CheckoutSession = { id, url: `https://checkout.stripe.com/c/pay/${id}`, livemode: false };
      byKey.set(req.idempotencyKey, session);
      return session;
    },
  };
}
