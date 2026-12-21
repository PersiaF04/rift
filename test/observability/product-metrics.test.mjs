import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SUCCESS_METRICS, FUNNELS, evaluateTarget, computeFunnel, buildDashboard } from '../../observability/product-metrics.ts';

function prdSuccessMetricNames() {
  const md = readFileSync(new URL('../../docs/prd/README.md', import.meta.url), 'utf8');
  return md.split('## Success metrics (v1)')[1].split('\n## ')[0]
    .split('\n')
    .filter((l) => l.startsWith('| ') && !l.startsWith('| Metric |') && !l.startsWith('| ---'))
    .map((l) => l.split('|')[1].trim());
}

test('every PRD success metric has a unique, read-only, parameterized query', () => {
  const prdNames = prdSuccessMetricNames();
  assert.deepEqual(SUCCESS_METRICS.map((m) => m.prdMetric), prdNames);
  assert.equal(new Set(SUCCESS_METRICS.map((m) => m.id)).size, prdNames.length);
  for (const q of [...SUCCESS_METRICS, ...FUNNELS]) {
    assert.match(q.sql.trim(), /^(SELECT|WITH)\b/i, q.id);
    assert.doesNotMatch(q.sql, /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i, q.id);
    assert.ok(q.sql.includes('$1') && q.sql.includes('$2'), `${q.id} must bind $1 and $2`);
  }
});

test('all three E19.R2 funnels anchor on step 0 and chain steps in order', () => {
  assert.deepEqual(FUNNELS.map((f) => f.id), ['install_to_first_clear', 'household_to_week2_rota', 'paywall_to_subscription']);
  for (const f of FUNNELS) assert.ok(f.steps.length >= 3 && f.sql.includes('JOIN s0') && f.sql.includes('JOIN s1'), f.id);
  assert.match(SUCCESS_METRICS.find((m) => m.id === 'day7_retention_rate').sql, /INTERVAL '8 days'/);
  const aiSql = SUCCESS_METRICS.find((m) => m.id === 'ai_cost_per_wap_usd').sql;
  assert.match(aiSql, /date_trunc\('week'/);
  assert.doesNotMatch(aiSql, /analytics_events/);
});

test('evaluateTarget handles <, >=, ==, boundaries and null', () => {
  assert.equal(evaluateTarget(119.9, { op: '<', value: 120, unit: 'seconds' }), 'pass');
  assert.equal(evaluateTarget(120, { op: '<', value: 120, unit: 'seconds' }), 'fail');
  assert.equal(evaluateTarget(0.35, { op: '>=', value: 0.35, unit: 'ratio' }), 'pass');
  assert.equal(evaluateTarget(0.34, { op: '>=', value: 0.35, unit: 'ratio' }), 'fail');
  assert.equal(evaluateTarget(1, { op: '==', value: 1, unit: 'ratio' }), 'pass');
  assert.equal(evaluateTarget(0.9, { op: '==', value: 1, unit: 'ratio' }), 'fail');
  assert.equal(evaluateTarget(null, { op: '>=', value: 0.5, unit: 'ratio' }), 'no_data');
});

test('computeFunnel computes step conversions and guards zero denominators', () => {
  const res = computeFunnel(FUNNELS[0], [{ step: 'install', count: 200 }, { step: 'onboarding_complete', count: 100 }, { step: 'first_rift_cleared', count: '50' }]);
  assert.deepEqual(res.steps.map((s) => [s.step, s.count, s.fromPrev, s.fromStart]), [['install', 200, 1, 1], ['onboarding_complete', 100, 0.5, 0.5], ['first_rift_cleared', 50, 0.5, 0.25]]);
  const empty = computeFunnel(FUNNELS[2], []);
  assert.deepEqual(empty.steps.map((s) => [s.count, s.fromPrev, s.fromStart]), [[0, null, null], [0, null, null], [0, null, null]]);
});

test('buildDashboard runs every metric and funnel query with window params and ceiling', async () => {
  const calls = [];
  const fakeDb = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('ai_cost_ledger')) return { rows: [{ value: '0.28' }] };
      if (sql.includes('PERCENTILE_CONT')) return { rows: [{ value: 95 }] };
      if (sql.includes('UNION ALL')) return { rows: [{ step: 'install', count: 10 }] };
      return { rows: [] };
    },
  };
  const from = new Date('2026-12-01T00:00:00.000Z');
  const to = new Date('2026-12-15T00:00:00.000Z');
  const dash = await buildDashboard(fakeDb, { from, to, aiCostCeilingUsd: 0.25 });
  assert.equal(calls.length, SUCCESS_METRICS.length + FUNNELS.length);
  for (const c of calls) assert.deepEqual(c.params, [from.toISOString(), to.toISOString()]);
  assert.equal(dash.metrics.find((m) => m.id === 'install_to_first_clear_median_s').status, 'pass');
  assert.equal(dash.metrics.find((m) => m.id === 'ai_cost_per_wap_usd').status, 'fail');
  assert.equal(dash.metrics.find((m) => m.id === 'day7_retention_rate').status, 'no_data');
  assert.equal(dash.funnels[0].steps[0].count, 10);
  await assert.rejects(() => buildDashboard(fakeDb, { from: to, to: from }), RangeError);
  await assert.rejects(() => buildDashboard(fakeDb, { from, to, aiCostCeilingUsd: 0 }), RangeError);
});
