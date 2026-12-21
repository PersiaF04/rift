import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BillingError, createMemorySubscriptionStore, getPlayerEntitlement, ingestSubscriptionEvent,
} from '../../services/api/src/billing/index.ts';

const ev = (o = {}) => ({
  eventId: 'e1', provider: 'storekit', originalTransactionId: 'otx-1', playerId: 'p1',
  kind: 'purchased', occurredAt: 1000, currentPeriodEnd: 5000, ...o,
});
const setup = () => ({ store: createMemorySubscriptionStore(), now: () => 2000 });

test('ingestion applies once and dedupes replays on (provider, event_id) under SERIALIZABLE', async () => {
  const deps = setup();
  const first = await ingestSubscriptionEvent(deps, ev());
  assert.equal(first.status, 'applied');
  assert.equal(first.record.state, 'active');
  assert.equal(deps.store.lastIsolation, 'SERIALIZABLE');
  const replay = await ingestSubscriptionEvent(deps, ev({ kind: 'revoked', occurredAt: 1500 }));
  assert.equal(replay.status, 'duplicate');
  assert.equal((await getPlayerEntitlement(deps, 'p1')).tier, 'paid');
  // Same event id from another provider is a distinct event.
  assert.equal((await ingestSubscriptionEvent(deps, ev({ provider: 'play_billing', originalTransactionId: 'tok-1' }))).status, 'applied');
});

test('concurrent deliveries of one event apply exactly once', async () => {
  const deps = setup();
  const results = await Promise.all(Array.from({ length: 5 }, () => ingestSubscriptionEvent(deps, ev())));
  assert.deepEqual(results.map((r) => r.status).sort(), ['applied', 'duplicate', 'duplicate', 'duplicate', 'duplicate']);
});

test('out-of-order events are rejected as stale and do not change state', async () => {
  const deps = setup();
  await ingestSubscriptionEvent(deps, ev({ eventId: 'e2', kind: 'expired', occurredAt: 3000 }));
  const late = await ingestSubscriptionEvent(deps, ev({ eventId: 'e1', kind: 'renewed', occurredAt: 1000 }));
  assert.equal(late.status, 'stale');
  assert.equal(late.record.state, 'expired');
  const ent = await getPlayerEntitlement(deps, 'p1');
  assert.equal(ent.tier, 'free');
  assert.equal(ent.state, 'expired');
});

test('an event for a receipt owned by another player is a conflict and rolls back', async () => {
  const deps = setup();
  await ingestSubscriptionEvent(deps, ev());
  await assert.rejects(
    ingestSubscriptionEvent(deps, ev({ eventId: 'e9', playerId: 'p2', occurredAt: 1500 })),
    (err) => err instanceof BillingError && err.code === 'receipt_owned_by_another_player',
  );
  await assert.rejects(ingestSubscriptionEvent(deps, ev({ playerId: 'p2' })), (e) => e.code === 'receipt_owned_by_another_player');
  assert.equal((await getPlayerEntitlement(deps, 'p2')).tier, 'free');
  // Rolled back: the event id is not burned, so a correct retry for the owner still applies.
  assert.equal((await ingestSubscriptionEvent(deps, ev({ eventId: 'e9', occurredAt: 1500, kind: 'renewed' }))).status, 'applied');
});

test('malformed events are rejected before touching the store', async () => {
  const deps = setup();
  await assert.rejects(ingestSubscriptionEvent(deps, ev({ eventId: '' })), (e) => e.code === 'invalid_event');
  await assert.rejects(ingestSubscriptionEvent(deps, ev({ occurredAt: Number.NaN })), (e) => e.code === 'invalid_event');
  assert.equal(deps.store.lastIsolation, null);
});

test('entitlement spans providers and ignores other players', async () => {
  const deps = setup();
  await ingestSubscriptionEvent(deps, ev({ eventId: 'a', provider: 'stripe', originalTransactionId: 'sub_1', kind: 'canceled', currentPeriodEnd: 2500 }));
  await ingestSubscriptionEvent(deps, ev({ eventId: 'b', originalTransactionId: 'otx-9', playerId: 'p3', currentPeriodEnd: 9000 }));
  const ent = await getPlayerEntitlement(deps, 'p1');
  assert.equal(ent.provider, 'stripe');
  assert.equal(ent.expiresAt, 2500);
  assert.equal((await getPlayerEntitlement(deps, 'nobody')).state, 'none');
});

test('schema binds each receipt to one player and dedupes events per provider', async () => {
  const sql = await readFile(new URL('../../services/api/db/billing-subscriptions.sql', import.meta.url), 'utf8');
  assert.match(sql, /UNIQUE \(provider, original_transaction_id\)/);
  assert.match(sql, /UNIQUE \(provider, event_id\)/);
  assert.match(sql, /player_id\s+text\s+NOT NULL/);
});
