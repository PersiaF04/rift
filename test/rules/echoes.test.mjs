import test from 'node:test';
import assert from 'node:assert/strict';
import { ECHOES, evaluateEcho, evaluateEchoes, utcHourOf } from '../../packages/rules/src/index.ts';

const day = (n) => `2026-12-${String(n).padStart(2, '0')}`;
const ev = (i, o = {}) => ({ id: `m${i}`, kind: 'rift_clear', at: `${day((i % 28) + 1)}T12:00:00Z`, ...o });
const many = (n, fn) => Array.from({ length: n }, (_, i) => ev(i + 1, fn(i)));

const SEEDED = {
  'first-seal': [many(1, () => ({})), []],
  'dawn-runner': [
    many(10, () => ({ at: '2026-12-01T06:30:00Z' })),
    [...many(9, () => ({ at: '2026-12-01T06:30:00Z' })), ev(10, { at: '2026-12-01T08:00:00Z' }), ev(11, { localHour: 3 }), ev(12, { at: 'bad' })],
  ],
  'night-watch': [many(10, () => ({ localHour: 23 })), [...many(9, () => ({ localHour: 22 })), ev(10, { localHour: 21 })]],
  'full-rota': [[ev(1, { kind: 'rota_week_complete' })], [ev(1)]],
  'steady-house': [many(4, () => ({ kind: 'rota_week_complete' })), many(3, () => ({ kind: 'rota_week_complete' }))],
  'heavy-lifter': [many(5, () => ({ effort: 3 })), [...many(4, () => ({ effort: 3 })), ev(5, { effort: 2 }), ev(6)]],
  'house-keeper': [many(10, () => ({ taskType: 'chore' })), [...many(9, () => ({ taskType: 'chore' })), ev(10, { taskType: 'coding' })]],
  'code-smith': [many(10, () => ({ taskType: 'coding' })), many(9, () => ({ taskType: 'coding' }))],
  'deep-reader': [many(10, () => ({ taskType: 'reading' })), many(9, () => ({ taskType: 'reading' }))],
  'iron-frame': [many(10, () => ({ taskType: 'workout' })), many(9, () => ({ taskType: 'workout' }))],
  'quiet-scholar': [many(10, () => ({ taskType: 'study' })), many(9, () => ({ taskType: 'study' }))],
  'spoken-word': [many(5, () => ({ proofKind: 'recall' })), [...many(4, () => ({ proofKind: 'recall' })), ev(5, { proofKind: 'camera' })]],
  'lens-witness': [many(10, () => ({ proofKind: 'camera' })), many(9, () => ({ proofKind: 'camera' }))],
  'all-proofs': [
    ['camera', 'linked_service', 'housemate', 'recall'].map((proofKind, i) => ev(i + 1, { proofKind })),
    ['camera', 'camera', 'housemate', 'recall'].map((proofKind, i) => ev(i + 1, { proofKind })),
  ],
  'all-trades': [
    ['chore', 'study', 'workout', 'reading', 'coding'].map((taskType, i) => ev(i + 1, { taskType })),
    ['chore', 'study', 'workout', 'reading', undefined].map((taskType, i) => ev(i + 1, { taskType })),
  ],
  'seven-days': [
    many(7, (i) => ({ at: `${day(i + 1)}T10:00:00Z` })),
    [...many(6, (i) => ({ at: `${day(i + 1)}T10:00:00Z` })), ev(7, { at: `${day(1)}T15:00:00Z` })],
  ],
  'surge-day': [
    many(5, () => ({ at: '2026-12-05T10:00:00Z' })),
    [...many(4, () => ({ at: '2026-12-05T10:00:00Z' })), ev(5, { at: '2026-12-06T10:00:00Z' })],
  ],
  'unbroken-return': [[ev(1, { kind: 'return_clear' })], [ev(1)]],
  'rest-honoured': [many(3, () => ({ kind: 'rest_day' })), many(2, () => ({ kind: 'rest_day' }))],
  'trial-victor': [[ev(1, { kind: 'rank_trial_pass' })], [ev(1)]],
};

test('20 Echoes are defined with unique ids, hints, and none purchasable', () => {
  assert.equal(ECHOES.length, 20);
  assert.equal(new Set(ECHOES.map((e) => e.id)).size, 20);
  for (const e of ECHOES) {
    assert.ok(e.name.length > 0 && e.hint.length > 0, e.id);
    assert.equal(e.purchasable, false, e.id);
    for (const k of ['price', 'cost', 'sku', 'priceCents']) assert.equal(k in e, false, `${e.id}:${k}`);
  }
  assert.deepEqual(evaluateEchoes([]), []);
});

test('every Echo earns on its seeded history and stays locked below threshold', () => {
  assert.deepEqual(Object.keys(SEEDED).sort(), ECHOES.map((e) => e.id).sort());
  for (const def of ECHOES) {
    const [pass, fail] = SEEDED[def.id];
    const hit = evaluateEcho(def, pass);
    assert.ok(hit && hit.id === def.id && hit.momentIds.length === def.rule.min, def.id);
    assert.equal(evaluateEcho(def, fail), null, def.id);
  }
});

test('evaluateEchoes is data-driven and credits only the earning moments', () => {
  const custom = [{ id: 'custom-2', name: 'Custom', hint: 'Two clears.', purchasable: false, rule: { kind: 'count', min: 2, filter: {} } }];
  assert.deepEqual(evaluateEchoes([ev(1), ev(2), ev(3)], custom), [{ id: 'custom-2', momentIds: ['m1', 'm2'] }]);
  const earned = evaluateEchoes(SEEDED['dawn-runner'][0]);
  assert.deepEqual(earned.map((e) => e.id), ['first-seal', 'dawn-runner', 'surge-day']);
  assert.deepEqual(earned[0].momentIds, ['m1']);
  assert.deepEqual(earned[2].momentIds, ['m1', 'm2', 'm3', 'm4', 'm5']);
});

test('utcHourOf matches Date across zones and rejects junk without a clock', () => {
  const samples = ['2026-12-01T06:30:00Z', '2026-12-01T23:59:59.999Z', '2026-12-01T01:15:00+02:00', '2026-12-01T22:45-05:30', '2026-12-01'];
  for (const at of samples) assert.equal(utcHourOf(at), new Date(at).getUTCHours(), at);
  for (const bad of ['bad', '', '2026-12-01T6:30Z', '2026-12-01T06:30:00+0200']) assert.ok(Number.isNaN(utcHourOf(bad)), bad);
});

test('custom rules: one-sided hour windows, field filters and the moments each rule kind credits', () => {
  const def = (rule) => ({ id: 'x', name: 'X', hint: 'h', purchasable: false, rule });
  const late = def({ kind: 'count', min: 2, filter: { hourFrom: 20 } });
  assert.deepEqual(evaluateEcho(late, [ev(1, { localHour: 19 }), ev(2, { localHour: 20 }), ev(3, { at: 'bad' }), ev(4, { localHour: 23 })]), { id: 'x', momentIds: ['m2', 'm4'] });
  const early = def({ kind: 'count', min: 1, filter: { hourTo: 6 } });
  assert.equal(evaluateEcho(early, [ev(1, { localHour: 6 })]), null);
  assert.deepEqual(evaluateEcho(early, [ev(1, { localHour: 0 })]), { id: 'x', momentIds: ['m1'] });
  const hard = def({ kind: 'count', min: 1, filter: { taskType: 'workout', proofKind: 'camera', minEffort: 2 } });
  assert.equal(evaluateEcho(hard, [ev(1, { taskType: 'workout', proofKind: 'camera' }), ev(2, { taskType: 'workout', proofKind: 'housemate', effort: 3 })]), null);
  assert.deepEqual(evaluateEcho(hard, [ev(3, { taskType: 'workout', proofKind: 'camera', effort: 2 })]), { id: 'x', momentIds: ['m3'] });
  const days = def({ kind: 'distinct_days', min: 2, filter: {} });
  assert.deepEqual(evaluateEcho(days, [ev(1), ev(29), ev(2)]), { id: 'x', momentIds: ['m1', 'm2'] });
  const kinds = def({ kind: 'distinct_field', field: 'proofKind', min: 2, filter: {} });
  assert.deepEqual(evaluateEcho(kinds, [ev(1), ev(2, { proofKind: 'recall' }), ev(3, { proofKind: 'recall' }), ev(4, { proofKind: 'camera' })]), { id: 'x', momentIds: ['m2', 'm4'] });
  const burst = def({ kind: 'single_day', min: 2, filter: {} });
  assert.equal(evaluateEcho(burst, [ev(1), ev(2), ev(3)]), null);
  assert.deepEqual(evaluateEcho(burst, [ev(1), ev(2), ev(29)]), { id: 'x', momentIds: ['m1', 'm29'] });
});
