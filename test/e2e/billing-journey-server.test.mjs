import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runBillingJourney } from '../../scripts/billing-e2e/journey.ts';
import { createServerBillingSystem, toEntitlementView } from '../../scripts/billing-e2e/server-system.ts';
import { FREE_FEATURES } from '../../services/api/src/billing/index.ts';

const fixtureUrl = new URL('../../fixtures/billing/sandbox-runs.json', import.meta.url);
const buy = (over = {}) => ({ eventId: 'b1', store: 'stripe', kind: 'purchase', playerId: 'p1', at: '2026-12-01T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z', ...over });

test('every synthetic sandbox journey passes against the real server billing module', async () => {
  const data = JSON.parse(await readFile(fixtureUrl, 'utf8'));
  assert.ok(data.journeys.length >= 3);
  for (const journey of data.journeys) {
    await runBillingJourney(createServerBillingSystem(), journey);
  }
});

test('server dedupes a replayed webhook and keeps the original period end', async () => {
  const sys = createServerBillingSystem();
  assert.equal((await sys.ingest(buy())).applied, true);
  const replay = await sys.ingest(buy({ at: '2026-12-01T00:05:00Z', periodEnd: '2028-01-01T00:00:00Z' }));
  assert.equal(replay.applied, false);
  assert.equal(replay.entitlement.validUntil, '2027-01-01T00:00:00.000Z');
});

test('a stale out-of-order event never rolls back a newer state', async () => {
  const sys = createServerBillingSystem();
  await sys.ingest(buy());
  await sys.ingest(buy({ eventId: 'b2', kind: 'cancel', at: '2026-12-10T00:00:00Z' }));
  const late = await sys.ingest(buy({ eventId: 'b3', kind: 'renew', at: '2026-12-05T00:00:00Z', periodEnd: '2027-02-01T00:00:00Z' }));
  assert.equal(late.applied, false);
  assert.deepEqual(await sys.syncApp('p1', '2026-12-11T00:00:00Z'), { paid: true, status: 'canceled' });
});

test('refund revokes the app entitlement immediately, before period end', async () => {
  const sys = createServerBillingSystem();
  await sys.ingest(buy({ store: 'play' }));
  await sys.ingest(buy({ eventId: 'b2', store: 'play', kind: 'refund', at: '2026-12-02T00:00:00Z', periodEnd: undefined }));
  assert.deepEqual(await sys.syncApp('p1', '2026-12-02T00:00:01Z'), { paid: false, status: 'refunded' });
});

test('restore after refund does not re-grant paid entitlement, while a new purchase does', async () => {
  const sys = createServerBillingSystem();
  await sys.ingest(buy({ eventId: 'r1', store: 'storekit', playerId: 'p2' }));
  await sys.ingest(buy({ eventId: 'r2', store: 'storekit', kind: 'refund', playerId: 'p2', at: '2026-12-02T00:00:00Z', periodEnd: undefined }));
  const restored = await sys.ingest(buy({ eventId: 'r3', store: 'storekit', kind: 'restore', playerId: 'p2', at: '2026-12-03T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z' }));
  assert.equal(restored.applied, false);
  assert.equal(restored.entitlement.tier, 'free');
  assert.equal(restored.entitlement.status, 'refunded');
  assert.deepEqual(await sys.syncApp('p2', '2026-12-03T00:00:01Z'), { paid: false, status: 'refunded' });

  const repurchased = await sys.ingest(buy({ eventId: 'r4', store: 'storekit', kind: 'purchase', playerId: 'p2', at: '2026-12-04T00:00:00Z', periodEnd: '2027-02-01T00:00:00Z' }));
  assert.equal(repurchased.applied, true);
  assert.equal(repurchased.entitlement.tier, 'paid');
  assert.deepEqual(await sys.syncApp('p2', '2026-12-04T00:00:01Z'), { paid: true, status: 'active' });
});

test('the best grant wins across stores for one player', async () => {
  const sys = createServerBillingSystem();
  await sys.ingest(buy({ store: 'stripe', periodEnd: '2026-12-15T00:00:00Z' }));
  await sys.ingest(buy({ eventId: 'i1', store: 'storekit', periodEnd: '2027-03-01T00:00:00Z' }));
  const ent = await sys.entitlement('p1', '2026-12-20T00:00:00Z');
  assert.deepEqual(ent, { tier: 'paid', status: 'active', store: 'storekit', validUntil: '2027-03-01T00:00:00.000Z' });
});

test('unmapped server states fail loudly instead of guessing', () => {
  const base = { tier: 'paid', active: true, provider: 'stripe', expiresAt: 1, inGracePeriod: false, features: FREE_FEATURES };
  assert.throws(() => toEntitlementView({ ...base, state: 'revoked' }), /unmapped paid state: revoked/);
  assert.throws(() => toEntitlementView({ ...base, tier: 'free', active: false, state: 'active' }), /unmapped free state: active/);
});
