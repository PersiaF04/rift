import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { assertTestKey, createStripeTestClient, createFakeStripeClient, verifyStripeSignature, createMemoryWebhookStore, handleStripeWebhook } from '../../services/api/src/billing/index.ts';

const SECRET = 'whsec_test_signing_secret', NOW = 1_700_000_000;
const sign = (body, secret = SECRET, ts = NOW) => `t=${ts},v1=${createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;
const req = (idempotencyKey = 'idem-1') => ({ playerId: 'p1', priceId: 'price_test_pro', successUrl: 'https://rift.example/ok', cancelUrl: 'https://rift.example/cancel', idempotencyKey });

test('test keys only: rejects live and malformed keys, accepts sk_test_*', () => {
  for (const bad of ['', 'sk_live_abc123', 'pk_test_abc123', 'rk_live_123', 'sk_test_']) {
    assert.throws(() => assertTestKey(bad)); assert.throws(() => createStripeTestClient(bad)); assert.throws(() => createFakeStripeClient(bad));
  }
  assert.doesNotThrow(() => assertTestKey('sk_test_12345'));
});
test('checkout sends test key, subscription metadata and idempotency key; fake is idempotent', async () => {
  const calls = [];
  const client = createStripeTestClient('sk_test_abc', async (url, init) => {
    calls.push({ url, headers: init.headers, body: init.body });
    return new Response(JSON.stringify({ id: 'cs_test_9', url: 'https://checkout.stripe.com/c/pay/cs_test_9', livemode: false }), { status: 200 });
  });
  assert.equal((await client.createCheckoutSession(req('k-1'))).id, 'cs_test_9');
  assert.equal(calls[0].headers.authorization, 'Bearer sk_test_abc');
  assert.equal(calls[0].headers['idempotency-key'], 'k-1');
  assert.equal(new URLSearchParams(calls[0].body).get('subscription_data[metadata][player_id]'), 'p1');
  const fake = createFakeStripeClient('sk_test_fake');
  assert.deepEqual(await fake.createCheckoutSession(req('k-1')), await fake.createCheckoutSession(req('k-1')));
  assert.notEqual((await fake.createCheckoutSession(req('k-1'))).id, (await fake.createCheckoutSession(req('k-2'))).id);
});
test('signature verification checks hmac, secret prefix, tolerance and key rotation', () => {
  const body = JSON.stringify({ id: 'evt_1', type: 'ping', livemode: false });
  assert.equal(verifyStripeSignature(body, sign(body), SECRET, NOW), true);
  assert.equal(verifyStripeSignature(body, `t=${NOW},v1=0000,${sign(body).slice(13)}`, SECRET, NOW), true);
  assert.equal(verifyStripeSignature(body + ' ', sign(body), SECRET, NOW), false);
  assert.equal(verifyStripeSignature(body, sign(body, 'whsec_wrong'), SECRET, NOW), false);
  assert.equal(verifyStripeSignature(body, sign(body, SECRET, NOW - 301), SECRET, NOW), false);
  assert.equal(verifyStripeSignature(body, sign(body, 'bad_prefix'), 'bad_prefix', NOW), false);
});
test('webhook replay (sequential, concurrent, async payment) never double-grants, and rejects livemode', async () => {
  const grants = [];
  const deps = { webhookSecret: SECRET, store: createMemoryWebhookStore(), nowSec: () => NOW, onEntitlement: async (a) => { await Promise.resolve(); grants.push(a); } };
  const live = JSON.stringify({ id: 'evt_live', type: 'checkout.session.completed', created: NOW, livemode: true, data: { object: { client_reference_id: 'p1' } } });
  assert.deepEqual(await handleStripeWebhook(deps, live, sign(live)), { ok: false, reason: 'live_mode_rejected' });
  const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', created: NOW, livemode: false, data: { object: { id: 'cs_1', client_reference_id: 'p1', subscription: 'sub_1' } } });
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => handleStripeWebhook(deps, body, sign(body))));
  assert.equal(results.filter((r) => r.ok && r.status === 'applied').length, 1);
  assert.equal(results.filter((r) => r.ok && r.status === 'duplicate').length, 4);
  assert.deepEqual(await handleStripeWebhook(deps, body, sign(body)), { ok: true, status: 'duplicate', eventId: 'evt_1' });
  const unpaid = JSON.stringify({ id: 'evt_unpaid', type: 'checkout.session.completed', created: NOW, livemode: false, data: { object: { id: 'cs_2', client_reference_id: 'p1', payment_status: 'unpaid' } } });
  assert.deepEqual(await handleStripeWebhook(deps, unpaid, sign(unpaid)), { ok: true, status: 'ignored', eventId: 'evt_unpaid' });
  const asyncOk = JSON.stringify({ id: 'evt_async', type: 'checkout.session.async_payment_succeeded', created: NOW, livemode: false, data: { object: { id: 'cs_2', client_reference_id: 'p1', subscription: 'sub_2' } } });
  assert.deepEqual(await handleStripeWebhook(deps, asyncOk, sign(asyncOk)), { ok: true, status: 'applied', eventId: 'evt_async' });
  assert.deepEqual(await handleStripeWebhook(deps, asyncOk, sign(asyncOk)), { ok: true, status: 'duplicate', eventId: 'evt_async' });
  assert.equal(grants.length, 2);
});

test('failed entitlement write rolls back so Stripe retry grants once', async () => {
  let failOnce = true;
  const grants = [];
  const deps = { webhookSecret: SECRET, store: createMemoryWebhookStore(), nowSec: () => NOW, onEntitlement: async (a) => { if (failOnce) { failOnce = false; throw new Error('db down'); } grants.push(a); } };
  const body = JSON.stringify({ id: 'evt_retry', type: 'customer.subscription.deleted', created: NOW, livemode: false, data: { object: { id: 'sub_1', metadata: { player_id: 'p2' } } } });
  await assert.rejects(() => handleStripeWebhook(deps, body, sign(body)), /db down/);
  assert.deepEqual(await handleStripeWebhook(deps, body, sign(body)), { ok: true, status: 'applied', eventId: 'evt_retry' });
  assert.deepEqual(await handleStripeWebhook(deps, body, sign(body)), { ok: true, status: 'duplicate', eventId: 'evt_retry' });
  assert.equal(grants.length, 1);
  assert.equal(grants[0].kind, 'revoke');
});

test('signature header parsing rejects missing, non-numeric or malformed parts and tolerates spaces', () => {
  const body = JSON.stringify({ id: 'evt_h', type: 'ping', livemode: false });
  const hex = sign(body).slice(sign(body).indexOf('v1=') + 3);
  assert.equal(verifyStripeSignature(body, undefined, SECRET, NOW), false);
  assert.equal(verifyStripeSignature(body, `v1=${hex}`, SECRET, NOW), false);
  assert.equal(verifyStripeSignature(body, `t=abc,v1=${hex}`, SECRET, NOW), false);
  assert.equal(verifyStripeSignature(body, `t=${NOW},v1=`, SECRET, NOW), false);
  assert.equal(verifyStripeSignature(body, `t=${NOW},v1=${hex.slice(2)}`, SECRET, NOW), false);
  assert.equal(verifyStripeSignature(body, ` t=${NOW} , v0=abc , v1=${hex} `, SECRET, NOW), true);
});

test('webhook rejects unparsable or incomplete events and maps checkout grants to player and subscription', async () => {
  const grants = [];
  const deps = { webhookSecret: SECRET, store: createMemoryWebhookStore(), nowSec: () => NOW, onEntitlement: async (a) => { grants.push(a); } };
  const send = (obj) => { const b = typeof obj === 'string' ? obj : JSON.stringify(obj); return handleStripeWebhook(deps, b, sign(b)); };
  assert.deepEqual(await send('{not json'), { ok: false, reason: 'invalid_payload' });
  assert.deepEqual(await send({ id: 'e1', type: 'checkout.session.completed', livemode: false }), { ok: false, reason: 'invalid_payload' });
  assert.deepEqual(await send({ id: 'e1', type: 'checkout.session.completed', created: NOW }), { ok: false, reason: 'live_mode_rejected' });
  assert.deepEqual(await send({ id: 'e2', type: 'invoice.paid', created: NOW, livemode: false, data: { object: { client_reference_id: 'p1' } } }), { ok: true, status: 'ignored', eventId: 'e2' });
  assert.deepEqual(await send({ id: 'e3', type: 'checkout.session.completed', created: NOW, livemode: false, data: { object: { id: 'cs_3' } } }), { ok: true, status: 'ignored', eventId: 'e3' });
  assert.equal((await send({ id: 'e4', type: 'checkout.session.completed', created: NOW, livemode: false, data: { object: { id: 'cs_4', metadata: { player_id: 'p4' } } } })).status, 'applied');
  assert.deepEqual(grants, [{ eventId: 'e4', playerId: 'p4', kind: 'grant', subscriptionId: 'cs_4', occurredAt: NOW }]);
});
