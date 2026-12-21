import test from 'node:test';
import assert from 'node:assert/strict';
import { createCircuitBreaker } from '../../services/workers/src/router/breaker.ts';
import { createModelRouter } from '../../services/workers/src/router/modelRouter.ts';

const cfg = { timeoutMs: 30, failureThreshold: 2, cooldownMs: 1000 };
const req = { proofId: 'p1', taskType: 'chore', beforeRef: 'b', afterRef: 'a' };

test('circuit breaker trips, waits cooldown, allows one probe, and ignores late pre-trip results', () => {
  const clock = { t: 0 };
  const b = createCircuitBreaker({ failureThreshold: 2, cooldownMs: 1000, now: () => clock.t });
  const stale = b.allow();
  assert.notEqual(stale, null);
  b.onFailure(b.allow());
  b.onFailure(b.allow());
  assert.equal(b.state(), 'open');
  assert.equal(b.allow(), null);

  // Late pre-trip success or failure must neither close nor extend cooldown.
  clock.t = 500;
  b.onSuccess(stale);
  b.onFailure(stale);
  assert.equal(b.state(), 'open');

  clock.t = 1000;
  assert.equal(b.state(), 'half_open');
  const p1 = b.allow();
  assert.notEqual(p1, null);
  assert.equal(b.allow(), null);
  b.onFailure(p1);
  assert.equal(b.state(), 'open');

  clock.t = 2000;
  const p2 = b.allow();
  assert.notEqual(p2, null);
  b.onSuccess(p2);
  assert.equal(b.state(), 'closed');
});

test('router picks cheapest confident vendor and skips expensive ones', async () => {
  const calls = [];
  const expensive = { id: 'big', costCents: 10, async judge() { calls.push('big'); return { approved: true, confidence: 0.99 }; } };
  const cheap = { id: 'mini', costCents: 1, async judge() { calls.push('mini'); return { approved: true, confidence: 0.9 }; } };
  const router = createModelRouter({
    vendors: [{ vendor: expensive, config: cfg }, { vendor: cheap, config: cfg }],
    confidenceThreshold: 0.8, now: () => 0,
  });
  assert.deepEqual(await router.route(req), { kind: 'verdict', vendorId: 'mini', approved: true, confidence: 0.9, reason: undefined });
  assert.deepEqual(calls, ['mini']);
});

test('router escalates on low confidence, handles timeouts and returns unavailable when all fail', async () => {
  const clock = { t: 0 };
  const unsure = { id: 'v1', costCents: 1, async judge() { return { approved: true, confidence: 0.4 }; } };
  const slow = { id: 'v2', costCents: 2, judge: (_r, sig) => new Promise((_res, rej) => sig.addEventListener('abort', () => rej(new Error('aborted')))) };
  const strong = { id: 'v3', costCents: 5, async judge() { return { approved: false, confidence: 0.95, reason: 'messy' }; } };
  const r1 = createModelRouter({
    vendors: [{ vendor: unsure, config: cfg }, { vendor: slow, config: cfg }, { vendor: strong, config: cfg }],
    confidenceThreshold: 0.8, now: () => clock.t,
  });
  assert.deepEqual(await r1.route(req), { kind: 'verdict', vendorId: 'v3', approved: false, confidence: 0.95, reason: 'messy' });

  const broken = { id: 'down', costCents: 1, async judge() { throw new Error('503'); } };
  const r2 = createModelRouter({ vendors: [{ vendor: broken, config: cfg }], confidenceThreshold: 0.8, now: () => clock.t });
  assert.deepEqual(await r2.route(req), { kind: 'unavailable', reason: 'vendors_unavailable' });
  assert.deepEqual(await r2.route(req), { kind: 'unavailable', reason: 'vendors_unavailable' });
  assert.equal(r2.breakers.get('down').state(), 'open');
});
