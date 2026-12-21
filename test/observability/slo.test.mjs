import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BURN_THRESHOLDS,
  JOURNEY_SLOS,
  burnRate,
  evaluateBurnAlert,
  evaluateJourneySlo,
  p99,
} from '../../observability/slo.ts';

const byJourney = (id) => JOURNEY_SLOS.find((s) => s.journey === id);
const okWindow = { bad: 0, total: 1000 };

test('E17.R2 defines p99 SLOs for open_rift, submit_proof and rank_up', () => {
  assert.deepEqual(JOURNEY_SLOS.map((s) => s.journey), ['open_rift', 'submit_proof', 'rank_up']);
  for (const s of JOURNEY_SLOS) {
    assert.ok(s.p99TargetMs > 0);
    assert.ok(s.objective > 0 && s.objective < 1);
    assert.equal(s.windowDays, 30);
  }
});

test('p99 computes nearest-rank 99th percentile and ignores invalid samples', () => {
  assert.equal(p99([]), null);
  assert.equal(p99([-5, Number.NaN, Number.POSITIVE_INFINITY]), null);
  assert.equal(p99([42]), 42);
  const hundred = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(p99(hundred), 99);
});

test('fast burn pages only when both 1h and 5m windows exceed 14.4x', () => {
  const slo = byJourney('submit_proof');
  const hot = { bad: 20, total: 1000 }; // 2% error -> 20x burn on 99.9% SLO
  assert.equal(burnRate(hot, slo.objective).toFixed(1), '20.0');
  const firing = evaluateBurnAlert(slo, { fastLong: hot, fastShort: hot, slowLong: okWindow, slowShort: okWindow });
  assert.equal(firing.severity, 'page');
  assert.ok(firing.fastLong >= BURN_THRESHOLDS.fast && firing.fastShort >= BURN_THRESHOLDS.fast);

  // Short window recovered -> no page alert (prevents flapping).
  const recovered = evaluateBurnAlert(slo, { fastLong: hot, fastShort: okWindow, slowLong: okWindow, slowShort: okWindow });
  assert.equal(recovered.severity, 'ok');
});

test('slow burn tickets only when both 6h and 30m windows exceed 6x', () => {
  const slo = byJourney('open_rift');
  const warm = { bad: 7, total: 1000 }; // 0.7% error -> 7x burn on 99.9% SLO
  const ticket = evaluateBurnAlert(slo, { fastLong: okWindow, fastShort: okWindow, slowLong: warm, slowShort: warm });
  assert.equal(ticket.severity, 'ticket');

  const singleWindow = evaluateBurnAlert(slo, { fastLong: okWindow, fastShort: okWindow, slowLong: warm, slowShort: okWindow });
  assert.equal(singleWindow.severity, 'ok');
});

test('evaluateJourneySlo reports p99 compliance alongside burn alerts', () => {
  const slo = byJourney('rank_up');
  const clean = { fastLong: okWindow, fastShort: okWindow, slowLong: okWindow, slowShort: okWindow };
  const healthy = evaluateJourneySlo(slo, [100, 200, 900], clean);
  assert.equal(healthy.p99Met, true);
  assert.equal(healthy.severity, 'ok');

  const slow = evaluateJourneySlo(slo, [100, 200, 1500], clean);
  assert.equal(slow.p99Ms, 1500);
  assert.equal(slow.p99Met, false);
  assert.equal(burnRate({ bad: 0, total: 0 }, slo.objective), 0);
  assert.throws(() => burnRate(okWindow, 1), RangeError);
});
