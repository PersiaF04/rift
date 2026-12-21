import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateType, wilsonUpper95, CHEAT_KINDS } from '../../packages/rules/src/index.ts';
import { CHEAT_KINDS as FIXTURE_CHEAT_KINDS } from '../../scripts/proof-eval/fixture.ts';

const thresholds = {
  status: 'confirmed', maxFalseApprovalUpper: 0.02, maxFalseRejectionUpper: 0.06, maxCostUsd: 0.015,
  minCheats: 300, minGenuine: 300, minCheatKindShare: 0.2,
};
const metrics = {
  genuine: 300, cheats: 300, falseApprovals: 1, falseRejections: 5, costUpperUsd: 0.012,
  cheatsByKind: { 'reused-photo': 100, 'wrong-room': 100, 'staged-before-after': 100 },
};
const run = (m = {}, t = {}) => evaluateType({ ...metrics, ...m }, { ...thresholds, ...t });
const fails = (m, t, reason) => {
  const d = run(m, t);
  assert.equal(d.passed, false, reason);
  assert.ok(d.reasons.includes(reason), `${reason} not in ${d.reasons}`);
};

test('wilsonUpper95 matches the spec n=300 claim and is 1 with no samples', () => {
  assert.ok(wilsonUpper95(1, 300) < 0.02);
  assert.ok(wilsonUpper95(2, 300) > 0.02);
  assert.equal(wilsonUpper95(0, 0), 1);
  assert.ok(wilsonUpper95(300, 300) <= 1);
  assert.ok(wilsonUpper95(0, 300) > 0);
});

test('a type meeting every confirmed threshold passes with no reasons', () => {
  assert.deepEqual(run(), { passed: true, reasons: [] });
});

test('false approvals are gated on the upper bound, not the point estimate', () => {
  fails({ falseApprovals: 2 }, {}, 'false_approvals_too_high'); // point 0.67%, UCB95 2.4%
  fails({ falseRejections: 30 }, {}, 'false_rejections_too_high');
});

test('cost: over the ceiling, unknown, or ceiling unset all fail', () => {
  fails({ costUpperUsd: 0.02 }, {}, 'cost_too_high');
  fails({ costUpperUsd: null }, {}, 'cost_too_high');
  fails({}, { maxCostUsd: null }, 'cost_ceiling_unset');
  fails({}, { maxCostUsd: Number.NaN }, 'cost_ceiling_unset');
});

test('proposed or malformed thresholds never open a gate', () => {
  fails({}, { status: 'proposed' }, 'thresholds_not_confirmed');
  fails({}, { minCheats: -1 }, 'thresholds_invalid');
  fails({}, { maxFalseApprovalUpper: '0.02' }, 'thresholds_invalid');
});

test('sample minimums: thin or empty sets fail', () => {
  fails({ genuine: 299 }, {}, 'too_few_genuine');
  fails({ cheats: 299 }, {}, 'too_few_cheats');
  const empty = { genuine: 0, cheats: 0, falseApprovals: 0, falseRejections: 0 };
  for (const r of ['too_few_cheats', 'too_few_genuine', 'false_approvals_too_high']) fails(empty, { minCheats: 0, minGenuine: 0 }, r);
});

test('every cheat kind must be present at the minimum share', () => {
  fails({ cheatsByKind: { 'reused-photo': 200, 'wrong-room': 50, 'staged-before-after': 50 } }, {}, 'cheat_mix_wrong-room');
  fails({ cheatsByKind: { 'reused-photo': 150, 'wrong-room': 150 } }, {}, 'cheat_mix_staged-before-after');
  fails({ cheatsByKind: { 'reused-photo': 300, 'wrong-room': 0, 'staged-before-after': 0 } }, { minCheatKindShare: 0 }, 'cheat_mix_wrong-room');
});

test('the harness and the rule share one cheat-kind list', () => {
  assert.equal(FIXTURE_CHEAT_KINDS, CHEAT_KINDS);
});
