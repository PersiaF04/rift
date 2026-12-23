import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_FEATURES, PAID_FEATURES, applySubscriptionEvent, resolveEntitlement,
} from '../../services/api/src/billing/index.ts';

const sub = (o = {}) => ({
  provider: 'stripe', originalTransactionId: 'tx-1', playerId: 'p1', state: 'active',
  currentPeriodEnd: 2000, graceEndsAt: null, lastEventAt: 1000, lastEventId: 'ev-1', ...o,
});

test('no subscriptions yields free tier with E12.R1 limits', () => {
  assert.deepEqual(resolveEntitlement([], 1500), {
    tier: 'free', active: false, state: 'none', provider: null,
    expiresAt: null, inGracePeriod: false, features: FREE_FEATURES,
  });
});

test('entitlement per state across Stripe, StoreKit and Play Billing', () => {
  const cases = [
    [sub({ provider: 'stripe', state: 'trialing' }), 1500, 'paid', true, 'trialing', false, 2000],
    [sub({ provider: 'storekit', state: 'active' }), 1500, 'paid', true, 'active', false, 2000],
    [sub({ provider: 'storekit', state: 'active' }), 2000, 'free', false, 'expired', false, null],
    [sub({ provider: 'play_billing', state: 'grace_period', currentPeriodEnd: 1000, graceEndsAt: 2500 }), 2000, 'paid', true, 'grace_period', true, 2500],
    [sub({ provider: 'play_billing', state: 'grace_period', currentPeriodEnd: 1000, graceEndsAt: 2500 }), 2500, 'free', false, 'expired', false, null],
    [sub({ provider: 'stripe', state: 'canceled' }), 1500, 'paid', true, 'canceled', false, 2000],
    [sub({ provider: 'stripe', state: 'canceled' }), 2000, 'free', false, 'expired', false, null],
    [sub({ provider: 'storekit', state: 'billing_retry' }), 1500, 'free', false, 'billing_retry', false, null],
    [sub({ provider: 'play_billing', state: 'expired' }), 1500, 'free', false, 'expired', false, null],
    [sub({ provider: 'stripe', state: 'revoked', currentPeriodEnd: 9999 }), 1500, 'free', false, 'revoked', false, null],
  ];
  for (const [record, now, tier, active, state, inGracePeriod, expiresAt] of cases) {
    const ent = resolveEntitlement([record], now);
    assert.deepEqual(
      { tier: ent.tier, active: ent.active, state: ent.state, inGracePeriod: ent.inGracePeriod, expiresAt: ent.expiresAt },
      { tier, active, state, inGracePeriod, expiresAt },
      `${record.provider}:${record.state}@${now}`,
    );
    assert.deepEqual(ent.features, active ? PAID_FEATURES : FREE_FEATURES);
  }
});

test('multi-provider resolution prefers non-grace active over grace and furthest expiry', () => {
  const ent = resolveEntitlement([
    sub({ provider: 'storekit', state: 'expired', currentPeriodEnd: 1000 }),
    sub({ provider: 'play_billing', state: 'grace_period', currentPeriodEnd: 1000, graceEndsAt: 5000 }),
    sub({ provider: 'stripe', state: 'active', currentPeriodEnd: 3000 }),
  ], 1500);
  assert.deepEqual({ provider: ent.provider, inGracePeriod: ent.inGracePeriod, expiresAt: ent.expiresAt }, {
    provider: 'stripe', inGracePeriod: false, expiresAt: 3000,
  });
});

test('applySubscriptionEvent enforces monotonic ordering, grace transitions, and single-owner receipts', () => {
  const base = { provider: 'storekit', originalTransactionId: 'orig-9', playerId: 'p1', currentPeriodEnd: 3000 };
  const trial = applySubscriptionEvent(null, { ...base, eventId: 'e0', kind: 'trial_started', occurredAt: 500 });
  const bought = applySubscriptionEvent(trial.record, { ...base, eventId: 'e1', kind: 'purchased', occurredAt: 1000 });
  const graced = applySubscriptionEvent(bought.record, { ...base, eventId: 'e2', kind: 'entered_grace', occurredAt: 1500, graceEndsAt: 3500 });
  const restored = applySubscriptionEvent(graced.record, { ...base, eventId: 'e3', kind: 'restored', occurredAt: 2000, currentPeriodEnd: 6000 });
  assert.deepEqual(
    [trial.record.state, bought.record.state, graced.record.state, graced.record.graceEndsAt, restored.record.state, restored.record.graceEndsAt],
    ['trialing', 'active', 'grace_period', 3500, 'active', null],
  );
  assert.equal(applySubscriptionEvent(restored.record, { ...base, eventId: 'e_old', kind: 'canceled', occurredAt: 1800 }).applied, false);
  assert.equal(applySubscriptionEvent(restored.record, { ...base, eventId: 'e3', kind: 'revoked', occurredAt: 2500 }).applied, false);
  assert.throws(() => applySubscriptionEvent(restored.record, { ...base, playerId: 'p2', eventId: 'e4', kind: 'restored', occurredAt: 3000 }), /receipt_owned_by_another_player/);
  assert.throws(() => applySubscriptionEvent(restored.record, { ...base, originalTransactionId: 'other', eventId: 'e5', kind: 'renewed', occurredAt: 3100 }), /subscription_identity_mismatch/);
});

test('revoked is terminal against restore and non-purchase events, while a new purchase still grants', () => {
  const base = { provider: 'storekit', originalTransactionId: 'orig-10', playerId: 'p1', currentPeriodEnd: 5000 };
  const bought = applySubscriptionEvent(null, { ...base, eventId: 'r1', kind: 'purchased', occurredAt: 1000 });
  const revoked = applySubscriptionEvent(bought.record, { ...base, eventId: 'r2', kind: 'revoked', occurredAt: 2000 });
  assert.equal(revoked.record.state, 'revoked');

  for (const [eventId, kind] of [['r3', 'restored'], ['r4', 'entered_grace'], ['r5', 'canceled']]) {
    const ignored = applySubscriptionEvent(revoked.record, { ...base, eventId, kind, occurredAt: 3000, currentPeriodEnd: 9000, graceEndsAt: 9000 });
    assert.equal(ignored.applied, false);
    assert.equal(ignored.record.state, 'revoked');
    assert.equal(resolveEntitlement([ignored.record], 3500).tier, 'free');
  }

  const freshTx = applySubscriptionEvent(null, { ...base, originalTransactionId: 'orig-11', eventId: 'r6', kind: 'purchased', occurredAt: 4000, currentPeriodEnd: 9000 });
  assert.equal(resolveEntitlement([revoked.record, freshTx.record], 4500).tier, 'paid');

  const repurchased = applySubscriptionEvent(revoked.record, { ...base, eventId: 'r7', kind: 'purchased', occurredAt: 4000, currentPeriodEnd: 9000 });
  assert.equal(repurchased.applied, true);
  assert.equal(repurchased.record.state, 'active');
  assert.equal(resolveEntitlement([repurchased.record], 4500).tier, 'paid');
});
