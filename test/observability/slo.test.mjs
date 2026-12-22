import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BURN_THRESHOLDS,
  JOURNEY_SLOS,
  burnRate,
  classifySample,
  dispatchSloAlerts,
  evaluateBurnAlert,
  evaluateJourneySlo,
  evaluatePendingSpikeAlert,
  p99,
  summarizeWindow,
} from '../../observability/slo.ts';

const byJourney = (id) => JOURNEY_SLOS.find((s) => s.journey === id);
const okWindow = { bad: 0, total: 1000, pending: 0 };

test('E17.R2 defines 28-day p99 SLOs matching docs/prd/slos.md', () => {
  assert.deepEqual(
    JOURNEY_SLOS.map((s) => [s.journey, s.objective, s.p99TargetMs, s.windowDays]),
    [
      ['open_rift', 0.995, 1500, 28],
      ['submit_proof', 0.999, 2000, 28],
      ['proof_verdict', 0.99, 15000, 28],
      ['rank_up', 0.999, 1000, 28],
      ['leaderboard_rota_freshness', 0.995, 5000, 28],
    ],
  );
});

test('p99 computes nearest-rank 99th percentile and ignores invalid samples', () => {
  assert.equal(p99([]), null);
  assert.equal(p99([-5, Number.NaN, Number.POSITIVE_INFINITY]), null);
  assert.equal(p99([42]), 42);
  const hundred = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(p99(hundred), 99);
});

test('denominator excludes 4xx, 429, health probes and offline replay; separates pending', () => {
  const slo = byJourney('proof_verdict');
  const samples = [
    { statusCode: 200, durationMs: 300 },
    { statusCode: 200, durationMs: 20000 }, // slow -> failed
    { statusCode: 503, durationMs: 120 },   // 5xx -> failed
    { statusCode: 202, durationMs: 400, pendingVerification: true },
    { statusCode: 400, durationMs: 50 },
    { statusCode: 429, durationMs: 20 },
    { statusCode: 200, durationMs: 10, route: '/healthz' },
    { statusCode: 200, durationMs: 10, offline: true },
  ];
  assert.equal(classifySample(slo, samples[3]), 'pending_verification');
  assert.deepEqual(summarizeWindow(slo, samples), { bad: 2, total: 4, pending: 1 });
});

test('fast burn pages only when both 1h and 5m windows exceed 14.4x', () => {
  const slo = byJourney('submit_proof');
  const hot = { bad: 20, total: 1000 }; // 2% error -> 20x burn on 99.9% SLO
  assert.equal(burnRate(hot, slo.objective).toFixed(1), '20.0');
  const firing = evaluateBurnAlert(slo, { fastLong: hot, fastShort: hot, slowLong: okWindow, slowShort: okWindow });
  assert.equal(firing.severity, 'page');
  assert.equal(firing.rule, 'fast_burn');
  assert.ok(firing.fastLong >= BURN_THRESHOLDS.fast && firing.fastShort >= BURN_THRESHOLDS.fast);

  // Short window recovered -> no page alert (prevents flapping).
  const recovered = evaluateBurnAlert(slo, { fastLong: hot, fastShort: okWindow, slowLong: okWindow, slowShort: okWindow });
  assert.equal(recovered.severity, 'ok');
});

test('slow burn pages at 6x (6h/30m) and drift tickets at 1x (3d/6h)', () => {
  const slo = byJourney('open_rift');
  const warm = { bad: 35, total: 1000 }; // 3.5% -> 7x burn on 99.5% SLO
  const slowPage = evaluateBurnAlert(slo, { fastLong: okWindow, fastShort: okWindow, slowLong: warm, slowShort: warm });
  assert.equal(slowPage.severity, 'page');
  assert.equal(slowPage.rule, 'slow_burn');

  const drift = { bad: 6, total: 1000 }; // 0.6% -> 1.2x burn on 99.5% SLO
  const ticket = evaluateBurnAlert(slo, { fastLong: okWindow, fastShort: okWindow, slowLong: okWindow, slowShort: okWindow, driftLong: drift, driftShort: drift });
  assert.equal(ticket.severity, 'ticket');
  assert.equal(ticket.rule, 'drift');

  const singleWindow = evaluateBurnAlert(slo, { fastLong: okWindow, fastShort: okWindow, slowLong: warm, slowShort: okWindow, driftLong: drift, driftShort: okWindow });
  assert.equal(singleWindow.severity, 'ok');
});

test('pending spike pages above 5% across 15m/5m and dispatchSloAlerts fires on synthetic burn', () => {
  assert.equal(evaluatePendingSpikeAlert({ bad: 0, total: 100, pending: 5 }, { bad: 0, total: 100, pending: 5 }).severity, 'ok');
  const spikeWin = { bad: 0, total: 100, pending: 8 };
  assert.equal(evaluatePendingSpikeAlert(spikeWin, spikeWin).severity, 'page');

  const slo = byJourney('rank_up');
  const clean = { fastLong: okWindow, fastShort: okWindow, slowLong: okWindow, slowShort: okWindow };
  const slow = evaluateJourneySlo(slo, [100, 200, 1500], clean);
  assert.equal(slow.p99Ms, 1500);
  assert.equal(slow.p99Met, false);

  const syntheticBurn = evaluateJourneySlo(slo, [100, 200, 1500], { ...clean, fastLong: { bad: 20, total: 1000 }, fastShort: { bad: 20, total: 1000 } });
  const received = [];
  dispatchSloAlerts([slow, syntheticBurn], (a) => received.push(a), { longWindow: spikeWin, shortWindow: spikeWin });
  assert.deepEqual(received.map((a) => [a.journey, a.severity, a.rule]), [
    ['rank_up', 'page', 'fast_burn'],
    ['proof_verdict', 'page', 'pending_spike'],
  ]);
  assert.equal(burnRate({ bad: 0, total: 0 }, slo.objective), 0);
  assert.throws(() => burnRate(okWindow, 1), RangeError);
});
