import test from 'node:test';
import assert from 'node:assert/strict';
import { BURN_RATE_RULES, JOURNEY_SLOS, checkAllSlos, evaluateJourneySlo, evaluateWindow, p99 } from '../../observability/slo.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = 1_700_000_000_000;

function synth(journey, count, { windowMs, badEvery, durationMs = 100, badDurationMs = 100, badOk = false }) {
  const step = windowMs / count;
  return Array.from({ length: count }, (_, i) => {
    const isBad = badEvery > 0 && i % badEvery === 0;
    return { journey, atMs: NOW - windowMs + (i + 1) * step, durationMs: isBad ? badDurationMs : durationMs, ok: isBad ? badOk : true };
  });
}

test('SLOs cover open_rift, submit_proof and rank_up on p99', () => {
  assert.deepEqual(JOURNEY_SLOS.map((s) => s.journey), ['open_rift', 'submit_proof', 'rank_up']);
  for (const slo of JOURNEY_SLOS) assert.ok(slo.target > 0.9 && slo.target < 1 && slo.p99LatencyMs > 0);
  assert.equal(p99([]), null);
  assert.equal(p99(Array.from({ length: 100 }, (_, i) => i + 1)), 99);
});

test('healthy traffic and empty windows fire no burn-rate alerts', () => {
  assert.deepEqual(evaluateJourneySlo(JOURNEY_SLOS[0], [], NOW), []);
  const healthy = synth('open_rift', 200, { windowMs: 1 * HOUR, badEvery: 0, durationMs: 120 });
  assert.deepEqual(checkAllSlos(healthy, NOW), []);
});

test('synthetic fast error burn fires fast_page and notifies sink', () => {
  // 20% error rate (1 in 5) on 99% SLO = 20x burn rate (> 14.4x fast_page) across 1h and 5m.
  const samples = synth('submit_proof', 120, { windowMs: 1 * HOUR, badEvery: 5, durationMs: 400 });
  const delivered = [];
  const alerts = checkAllSlos(samples, NOW, (a) => delivered.push(a));
  const fast = alerts.find((a) => a.journey === 'submit_proof' && a.rule === 'fast_page');
  assert.ok(fast, 'expected fast_page alert on synthetic burn');
  assert.equal(fast.severity, 'page');
  assert.ok(fast.longBurnRate >= 14.4 && fast.shortBurnRate >= 14.4);
  assert.equal(delivered.length, alerts.length);
});

test('synthetic p99 latency breach fires burn-rate alert even when responses are ok', () => {
  // rank_up p99 budget is 1000ms; 20% of requests at 1500ms = 20x burn rate.
  const samples = synth('rank_up', 120, { windowMs: 1 * HOUR, badEvery: 5, durationMs: 200, badDurationMs: 1500, badOk: true });
  const alerts = checkAllSlos(samples, NOW);
  const fast = alerts.find((a) => a.journey === 'rank_up' && a.rule === 'fast_page');
  assert.ok(fast, 'expected fast_page alert on synthetic p99 latency burn');
  assert.equal(fast.shortP99Ms, 1500);
});

test('multi-window guard resets alert once short window recovers', () => {
  const open = JOURNEY_SLOS[0];
  const oldBad = Array.from({ length: 40 }, (_, i) => ({
    journey: 'open_rift', atMs: NOW - 40 * MIN + i * 30_000, durationMs: 100, ok: i % 2 === 0,
  }));
  const recentGood = synth('open_rift', 20, { windowMs: 5 * MIN, badEvery: 0, durationMs: 100 });
  const samples = [...oldBad, ...recentGood];
  assert.ok(evaluateWindow(open, samples, NOW, BURN_RATE_RULES[0].longWindowMs).burnRate >= 14.4);
  assert.deepEqual(evaluateJourneySlo(open, samples, NOW, [BURN_RATE_RULES[0]]), []);
});

test('slow burn fires ticket alert without paging', () => {
  // 2% error rate (1 in 50) = 2x burn rate (>= 1x slow_ticket, < 6x slow_page).
  const samples = synth('open_rift', 600, { windowMs: 72 * HOUR, badEvery: 50, durationMs: 100 });
  const alerts = checkAllSlos(samples, NOW);
  assert.deepEqual(alerts.map((a) => [a.journey, a.rule, a.severity]), [['open_rift', 'slow_ticket', 'ticket']]);
});
