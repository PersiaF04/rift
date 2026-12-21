import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STORES, EVENT_KINDS, createMemoryBillingSystem, runBillingJourney } from '../../scripts/billing-e2e/journey.ts';

const fixtureUrl = new URL('../../fixtures/billing/sandbox-runs.json', import.meta.url);

test('recorded sandbox runs cover every store and billing lifecycle event', async () => {
  const data = JSON.parse(await readFile(fixtureUrl, 'utf8'));
  const stores = new Set(data.journeys.map((j) => j.store));
  const kinds = new Set(data.journeys.flatMap((j) => j.steps.flatMap((s) => (s.event ? [s.event.kind] : []))));
  assert.deepEqual([...stores].sort(), [...STORES].sort());
  assert.deepEqual([...kinds].sort(), [...EVENT_KINDS].sort());
  for (const journey of data.journeys) {
    await runBillingJourney(createMemoryBillingSystem(), journey);
  }
});

test('webhook replay is idempotent and never extends validUntil', async () => {
  const sys = createMemoryBillingSystem();
  const ev = { eventId: 'dup-1', store: 'stripe', kind: 'purchase', playerId: 'p1', at: '2026-12-01T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z' };
  assert.equal((await sys.ingest(ev)).applied, true);
  const replay = await sys.ingest({ ...ev, periodEnd: '2028-01-01T00:00:00Z' });
  assert.equal(replay.applied, false);
  assert.equal(replay.entitlement.validUntil, '2027-01-01T00:00:00Z');
});

test('refund revokes entitlement immediately and blocks stale restore', async () => {
  const sys = createMemoryBillingSystem();
  await sys.ingest({ eventId: 'r1', store: 'storekit', kind: 'purchase', playerId: 'p2', at: '2026-12-01T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z' });
  await sys.ingest({ eventId: 'r2', store: 'storekit', kind: 'refund', playerId: 'p2', at: '2026-12-02T00:00:00Z' });
  await sys.ingest({ eventId: 'r3', store: 'storekit', kind: 'restore', playerId: 'p2', at: '2026-12-03T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z' });
  assert.deepEqual(await sys.syncApp('p2', '2026-12-03T00:00:00Z'), { paid: false, status: 'refunded' });
});

test('runBillingJourney fails loudly when app state drifts from server entitlement', async () => {
  const base = createMemoryBillingSystem();
  const drifted = { ...base, syncApp: async () => ({ paid: false, status: 'free' }) };
  await assert.rejects(
    runBillingJourney(drifted, {
      name: 'drift',
      store: 'play',
      playerId: 'p3',
      steps: [{ event: { eventId: 'd1', store: 'play', kind: 'purchase', playerId: 'p3', at: '2026-12-01T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z' }, at: '2026-12-01T00:00:00Z', expect: { applied: true, tier: 'paid', status: 'active', paid: true } }],
    }),
    /drift#0/,
  );
});
