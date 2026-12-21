import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const spec = readFileSync(new URL('../../docs/prd/slos.md', import.meta.url), 'utf8');

const JOURNEYS = [
  'Open Rift',
  'Submit proof',
  'Proof verdict',
  'Rank-up',
  'Leaderboard & rota freshness',
];

test('every journey defines X% of eligible requests/events succeed within Y s over 28 days with matching error budget', () => {
  for (const journey of JOURNEYS) {
    const escaped = journey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const row = new RegExp(
      `^\\|\\s*\\*\\*${escaped}\\*\\*\\s*\\|\\s*\`([0-9.]+)% of eligible (?:requests|events) succeed within ([0-9.]+) s over (28) days\`\\s*\\|\\s*\`([0-9.]+)%\`\\s*\\|`,
      'm',
    );
    const match = spec.match(row);
    assert.ok(match, `missing or malformed SLO row for journey "${journey}"`);
    const targetPct = Number(match[1]);
    const latencySec = Number(match[2]);
    const budgetPct = Number(match[4]);
    assert.ok(targetPct > 90 && targetPct < 100, `${journey} target out of range`);
    assert.ok(latencySec > 0, `${journey} latency must be positive`);
    assert.ok(
      Math.abs(100 - targetPct - budgetPct) < 1e-9,
      `${journey} error budget (${budgetPct}%) must equal 100 - ${targetPct}%`,
    );
  }
});

test('denominator rules exclude 4xx client errors, health probes, offline replay and 429 load shedding', () => {
  for (const token of ['/healthz', '/readyz', '429', 'Retry-After', 'Idempotency-Key', 'offline']) {
    assert.ok(spec.includes(token), `missing denominator rule for ${token}`);
  }
});

test('pending verification is tracked as its own outcome and never as a rejection or 5xx', () => {
  assert.match(spec, /never.*rejected because a vendor failed/i);
  assert.match(spec, /`verdict_within_target`/);
  assert.match(spec, /`pending_verification`/);
  assert.match(spec, /`failed`/);
  assert.match(spec, /99\.0% of eligible pending proofs resolve within 300 s over 28 days/);
});

test('burn-rate alert table matches 28-day (672 h) budget math', () => {
  const cases = [
    ['14.4', 1, 2.1],
    ['6.0', 6, 5.4],
    ['1.0', 72, 10.7],
  ];
  for (const [rate, hours, expectedPct] of cases) {
    const computed = Number(((Number(rate) * hours) / (28 * 24) * 100).toFixed(1));
    assert.equal(computed, expectedPct);
    assert.match(spec, new RegExp(`\`${rate}×\`[^\\n]*\`${expectedPct}%\``));
  }
});

test('error-budget policy specifies freeze at 0%, postmortem, load-shedding order and unfreeze criteria', () => {
  assert.match(spec, /Release freeze/i);
  assert.match(spec, /postmortem/i);
  assert.match(spec, /media-workers/);
  assert.match(spec, /Unfreeze/i);
});
