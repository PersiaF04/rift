import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createMemoryWebhookStore, handleStripeWebhook, orderSubscriptionEvent } from '../../services/api/src/billing/index.ts';

const SECRET = 'whsec_test_ordering', NOW = 1_700_000_000;
const sign = (body, ts = NOW) => `t=${ts},v1=${createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex')}`;
const checkout = (id, created, player = 'p1', sub = 'sub_1') => JSON.stringify({ id, type: 'checkout.session.completed', created, livemode: false, data: { object: { id: `cs_${id}`, client_reference_id: player, subscription: sub } } });
const deleted = (id, created, player = 'p1', sub = 'sub_1') => JSON.stringify({ id, type: 'customer.subscription.deleted', created, livemode: false, data: { object: { id: sub, metadata: { player_id: player } } } });
const setup = () => {
  const actions = [];
  return { actions, deps: { webhookSecret: SECRET, store: createMemoryWebhookStore(), nowSec: () => NOW, onEntitlement: async (a) => { actions.push(a); } } };
};
const send = (deps, body) => handleStripeWebhook(deps, body, sign(body));

test('orderSubscriptionEvent: first event applies, other player conflicts, older event is stale', () => {
  const g = { provider: 'storekit', originalTransactionId: 'otx_1', playerId: 'p1', occurredAt: 100 };
  assert.equal(orderSubscriptionEvent(null, g), 'apply');
  assert.equal(orderSubscriptionEvent({ playerId: 'p1', lastEventAt: 100 }, g), 'apply');
  assert.equal(orderSubscriptionEvent({ playerId: 'p1', lastEventAt: 101 }, g), 'stale');
  assert.equal(orderSubscriptionEvent({ playerId: 'p2', lastEventAt: 50 }, g), 'conflict');
});

test('out-of-order: an older cancellation arriving after a newer grant never revokes', async () => {
  const { deps, actions } = setup();
  assert.deepEqual(await send(deps, checkout('evt_new', NOW - 10)), { ok: true, status: 'applied', eventId: 'evt_new' });
  assert.deepEqual(await send(deps, deleted('evt_old', NOW - 60)), { ok: true, status: 'stale', eventId: 'evt_old' });
  assert.deepEqual(await send(deps, deleted('evt_old', NOW - 60)), { ok: true, status: 'duplicate', eventId: 'evt_old' });
  assert.deepEqual(actions.map((a) => [a.kind, a.occurredAt]), [['grant', NOW - 10]]);
  assert.deepEqual(await send(deps, deleted('evt_later', NOW - 5)), { ok: true, status: 'applied', eventId: 'evt_later' });
  assert.deepEqual(actions.map((a) => a.kind), ['grant', 'revoke']);
});

test('cross-account: a subscription bound to one player is rejected for another, nothing applied', async () => {
  const { deps, actions } = setup();
  await send(deps, checkout('evt_a', NOW - 30, 'p1'));
  assert.deepEqual(await send(deps, checkout('evt_b', NOW - 20, 'p2')), { ok: false, reason: 'receipt_owned_by_another_player' });
  assert.deepEqual(await send(deps, deleted('evt_c', NOW - 10, 'p2')), { ok: false, reason: 'receipt_owned_by_another_player' });
  assert.deepEqual(actions.map((a) => a.playerId), ['p1']);
  assert.equal((await send(deps, checkout('evt_d', NOW, 'p2', 'sub_2'))).ok, true);
});

test('concurrent grant and revoke for one subscription are serialized and ordered by created', async () => {
  const { deps, actions } = setup();
  const results = await Promise.all([send(deps, deleted('evt_r', NOW - 50)), send(deps, checkout('evt_g', NOW - 40)), send(deps, deleted('evt_r0', NOW - 90))]);
  assert.deepEqual(results.map((r) => r.status), ['applied', 'applied', 'stale']);
  assert.deepEqual(actions.map((a) => a.kind), ['revoke', 'grant']);
});

test('forged, expired and timestamp-less webhooks are rejected before any write', async () => {
  const { deps, actions } = setup();
  const body = checkout('evt_x', NOW);
  assert.deepEqual(await handleStripeWebhook(deps, body, sign(body, NOW - 301)), { ok: false, reason: 'invalid_signature' });
  assert.deepEqual(await handleStripeWebhook(deps, body, sign(body).replace(/v1=./, 'v1=0')), { ok: false, reason: 'invalid_signature' });
  const noCreated = JSON.stringify({ ...JSON.parse(body), created: undefined });
  assert.deepEqual(await send(deps, noCreated), { ok: false, reason: 'invalid_payload' });
  assert.equal(actions.length, 0);
});

test('schema binds each store subscription to one player via a primary key', () => {
  const sql = readFileSync(new URL('../../services/api/db/billing-owners.sql', import.meta.url), 'utf8');
  assert.match(sql, /PRIMARY KEY \(provider, original_transaction_id\)/);
  assert.match(sql, /FOR UPDATE/);
});
