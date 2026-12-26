import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { FREE_FEATURES, PAID_FEATURES, describeFeatures, offerPlan, offerRoutes } from '../../services/api/src/billing/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';

const SECRET = 'offer-secret-offer-secret-offer-0000';
const sessions = createSessionSigner(SECRET, () => 0);
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });
const ENV = { BILLING_PLAN_NAME: 'RIFT Plus', BILLING_PRICE_DISPLAY: '£4.99', BILLING_PERIOD: 'month', BILLING_TRIAL_DAYS: '7' };
const PLAN = { planName: 'RIFT Plus', priceDisplay: '£4.99', period: 'month', trialDays: 7 };

test('GET answers the app’s PaywallOffer: the configured plan and each tier’s features', async () => {
  await withV1(offerRoutes({ plan: PLAN, sessions }), async (call) => {
    const res = await call('/v1/billing/offer', { method: 'GET', headers: auth('p1') });
    assert.deepEqual(res, { status: 200, body: {
      ...PLAN,
      freeFeatures: ['Solo play', 'Core quests', 'One household'],
      paidFeatures: ['Weekly Ledger webtoon', 'Unlimited households', 'Rank Trials history', 'Advanced stats'],
    } });
  });
});

test('no bearer token is 401', async () => {
  await withV1(offerRoutes({ plan: PLAN, sessions }), async (call) => {
    assert.equal((await call('/v1/billing/offer', { method: 'GET' })).status, 401);
  });
});

test('the feature lines follow the entitlement table, so a tier change changes the paywall', () => {
  assert.deepEqual(describeFeatures(FREE_FEATURES), ['One household']);
  assert.equal(describeFeatures(PAID_FEATURES).length, 4);
  assert.deepEqual(describeFeatures({ ...FREE_FEATURES, maxHouseholds: 3, advancedStats: true }), ['3 households', 'Advanced stats']);
});

test('offerPlan: nothing set is no offer; a full plan parses; a partial or invalid one throws', () => {
  assert.equal(offerPlan({}), undefined);
  assert.equal(offerPlan({ BILLING_PLAN_NAME: ' ', BILLING_TRIAL_DAYS: '' }), undefined);
  assert.deepEqual(offerPlan({ ...ENV, BILLING_PLAN_NAME: '  RIFT Plus ' }), PLAN);
  assert.deepEqual(offerPlan({ ...ENV, BILLING_PERIOD: 'year', BILLING_TRIAL_DAYS: '0' }), { ...PLAN, period: 'year', trialDays: 0 });
  for (const bad of [{ BILLING_PLAN_NAME: 'RIFT Plus' }, { ...ENV, BILLING_PRICE_DISPLAY: '' }, { ...ENV, BILLING_PERIOD: 'week' },
    { ...ENV, BILLING_TRIAL_DAYS: '-1' }, { ...ENV, BILLING_TRIAL_DAYS: '7.5' }, { ...ENV, BILLING_TRIAL_DAYS: 'seven' }]) {
    assert.throws(() => offerPlan(bad), /BILLING_/);
  }
});

test('createV1 serves the offer only when the plan is configured', async (t) => {
  const db = { query: async () => ({ rows: [] }), tx: async (f) => f(db) };
  const serve = async (env) => {
    const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: SECRET, ...env }, () => 0) });
    await new Promise((r) => server.listen(0, r));
    t.after(() => new Promise((r) => server.close(r)));
    return (p) => fetch(`http://127.0.0.1:${server.address().port}${p}`, { headers: auth('p1') });
  };
  const on = await (await serve(ENV))('/v1/billing/offer');
  assert.equal(on.status, 200);
  assert.equal((await on.json()).priceDisplay, '£4.99');
  assert.equal((await (await serve({}))('/v1/billing/offer')).status, 404);
});
