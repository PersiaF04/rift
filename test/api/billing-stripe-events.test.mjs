import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  BillingError, createMemorySubscriptionStore, createMemoryWebhookStore, getPlayerEntitlement,
  handleStripeWebhook, stripeSubscriptionToEvent,
} from '../../services/api/src/billing/index.ts';

const SECRET = 'whsec_test_signing_secret', NOW = 1_700_000_000, GRACE = 7 * 86400_000;
const START = NOW - 100, END = NOW + 86400;
const sign = (body) => `t=${NOW},v1=${createHmac('sha256', SECRET).update(`${NOW}.${body}`).digest('hex')}`;
const evt = (type, sub = {}, o = {}) => ({
  id: 'evt_1', type, created: NOW, livemode: false,
  data: { object: { id: 'sub_1', status: 'active', current_period_start: START, current_period_end: END, metadata: { player_id: 'p1' }, ...sub } }, ...o,
});

test('mapper maps by status, not event type', () => {
  const kind = (type, sub, opts) => stripeSubscriptionToEvent(evt(type, sub), opts)?.kind ?? null;
  const c = 'customer.subscription.created', u = 'customer.subscription.updated', d = 'customer.subscription.deleted';
  assert.equal(kind(c, { status: 'trialing' }), 'trial_started');
  assert.equal(kind(c), 'purchased');
  assert.equal(kind(u), 'renewed');
  assert.equal(kind(u, { cancel_at_period_end: true }), 'canceled');
  assert.equal(kind(u, { status: 'past_due' }, { graceMs: GRACE }), 'entered_grace');
  assert.equal(kind(u, { status: 'past_due' }), 'billing_retry');
  assert.equal(kind(u, { status: 'unpaid' }), 'billing_retry');
  assert.equal(kind(u, { status: 'canceled' }), 'expired');
  assert.equal(kind(u, { status: 'paused' }), 'expired');
  assert.equal(kind(d), 'expired');
  assert.equal(kind(c, { status: 'incomplete' }), null);
  assert.equal(kind(u, { status: 'incomplete_expired' }), null);
  assert.equal(stripeSubscriptionToEvent({ id: 'e', type: 'invoice.payment_failed' }), null);
});

test('mapper uses ms times, fixed grace anchor and the items period-end fallback', () => {
  const m = stripeSubscriptionToEvent(evt('customer.subscription.updated', { status: 'past_due' }), { graceMs: GRACE });
  assert.equal(m.graceEndsAt, START * 1000 + GRACE);
  assert.equal(m.currentPeriodEnd, END * 1000);
  assert.equal(m.occurredAt, NOW * 1000);
  const item = stripeSubscriptionToEvent(evt('customer.subscription.updated', { current_period_end: undefined, items: { data: [{ current_period_end: END + 5 }] } }));
  assert.equal(item.currentPeriodEnd, (END + 5) * 1000);
});

test('mapper rejects events missing id, player_id or period end', () => {
  for (const sub of [{ id: undefined }, { metadata: {} }, { current_period_end: undefined }]) {
    assert.throws(() => stripeSubscriptionToEvent(evt('customer.subscription.updated', sub)), (e) => e instanceof BillingError && e.code === 'invalid_event');
  }
});

test('mapper anchors grace on the item period start and rejects grace without a start', () => {
  const u = 'customer.subscription.updated';
  const fromItem = stripeSubscriptionToEvent(evt(u, { status: 'past_due', current_period_start: undefined, items: { data: [{ current_period_start: START - 7 }] } }), { graceMs: GRACE });
  assert.equal(fromItem.graceEndsAt, (START - 7) * 1000 + GRACE);
  const noStart = evt(u, { status: 'past_due', current_period_start: undefined });
  assert.throws(() => stripeSubscriptionToEvent(noStart, { graceMs: GRACE }), (e) => e instanceof BillingError && e.code === 'invalid_event');
  assert.equal(stripeSubscriptionToEvent(evt(u, { current_period_start: undefined })).graceEndsAt, undefined);
  for (const o of [{ id: undefined }, { created: 1.5 }]) {
    assert.throws(() => stripeSubscriptionToEvent(evt(u, {}, o)), (e) => e instanceof BillingError && e.code === 'invalid_event');
  }
});

const setup = () => {
  const subscriptions = { store: createMemorySubscriptionStore(), now: () => NOW * 1000 };
  const deps = { webhookSecret: SECRET, store: createMemoryWebhookStore(), nowSec: () => NOW, subscriptions, graceMs: GRACE,
    onEntitlement: async () => { throw new Error('legacy path must be bypassed'); } };
  const send = (e) => { const body = JSON.stringify(e); return handleStripeWebhook(deps, body, sign(body)); };
  return { subscriptions, send };
};

test('webhook drives entitlement per state through ingestion', async () => {
  const { subscriptions, send } = setup();
  const ent = () => getPlayerEntitlement(subscriptions, 'p1');
  assert.equal((await send(evt('customer.subscription.created', {}, { id: 'e1' }))).status, 'applied');
  assert.deepEqual([(await ent()).tier, (await ent()).state], ['paid', 'active']);
  assert.equal((await send(evt('customer.subscription.updated', { status: 'past_due', current_period_end: NOW - 10 }, { id: 'e2', created: NOW + 1 }))).status, 'applied');
  const grace = await ent();
  assert.deepEqual([grace.tier, grace.state, grace.inGracePeriod], ['paid', 'grace_period', true]);
  assert.equal((await send(evt('customer.subscription.updated', { status: 'unpaid' }, { id: 'e3', created: NOW + 2 }))).status, 'applied');
  assert.deepEqual([(await ent()).tier, (await ent()).state], ['free', 'billing_retry']);
  assert.equal((await send(evt('customer.subscription.deleted', {}, { id: 'e4', created: NOW + 3 }))).status, 'applied');
  assert.deepEqual([(await ent()).tier, (await ent()).state], ['free', 'expired']);
});

test('replay is duplicate, older is stale, same-second events apply in delivery order', async () => {
  const { subscriptions, send } = setup();
  const e = evt('customer.subscription.created');
  await send(e);
  assert.equal((await send(e)).status, 'duplicate');
  assert.equal((await send(evt('customer.subscription.updated', { status: 'unpaid' }, { id: 'old', created: NOW - 5 }))).status, 'stale');
  assert.equal((await getPlayerEntitlement(subscriptions, 'p1')).state, 'active');
  // Pins current behaviour: only strictly older events are dropped.
  await send(evt('customer.subscription.updated', { status: 'unpaid' }, { id: 'same' }));
  assert.equal((await getPlayerEntitlement(subscriptions, 'p1')).state, 'billing_retry');
});

test('ownership guard, invalid payloads, ignored statuses and checkout bypass', async () => {
  const { subscriptions, send } = setup();
  await send(evt('customer.subscription.created'));
  const other = await send(evt('customer.subscription.updated', { metadata: { player_id: 'p2' } }, { id: 'e9', created: NOW + 9 }));
  assert.deepEqual(other, { ok: false, reason: 'receipt_owned_by_another_player' });
  assert.deepEqual(await send(evt('customer.subscription.updated', { metadata: {} }, { id: 'e8' })), { ok: false, reason: 'invalid_payload' });
  assert.equal((await send(evt('customer.subscription.created', { id: 'sub_2', status: 'incomplete', metadata: { player_id: 'p3' } }, { id: 'e7' }))).status, 'ignored');
  assert.equal((await getPlayerEntitlement(subscriptions, 'p3')).tier, 'free');
  const checkout = { id: 'e6', type: 'checkout.session.completed', created: NOW, livemode: false, data: { object: { id: 'cs_1', client_reference_id: 'p4', subscription: 'sub_4', payment_status: 'paid' } } };
  assert.equal((await send(checkout)).status, 'ignored');
});
