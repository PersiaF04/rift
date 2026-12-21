import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TASK_TYPES, CHEAT_KINDS } from '../../scripts/proof-eval/fixture.ts';

const spec = readFileSync(new URL('../../docs/prd/verification-gate.md', import.meta.url), 'utf8');
const prdReadme = readFileSync(new URL('../../docs/prd/README.md', import.meta.url), 'utf8');

function wilsonUpper95(k, n) {
  const z = 1.95996398454;
  const p = k / n;
  const z2 = z * z;
  return (p + z2 / (2 * n) + z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
}

test('PRD README indexes verification-gate.md', () => {
  assert.match(prdReadme, /\[verification-gate\.md\]\(verification-gate\.md\)/);
});

test('every TaskType has a threshold row with FAR <= 2.0%', () => {
  for (const taskType of TASK_TYPES) {
    const row = new RegExp(`^\\|\\s*\`${taskType}\`\\s*\\|[^\\n]*\\|\\s*≤\\s*([0-9.]+)%\\s*\\|\\s*≤\\s*([0-9.]+)%\\s*\\|\\s*≤\\s*\\$([0-9.]+)\\s*\\|$`, 'm');
    const match = spec.match(row);
    assert.ok(match, `missing threshold row for task type ${taskType}`);
    assert.ok(Number(match[1]) <= 2.0, `${taskType} FAR must be <= 2.0%`);
    assert.ok(Number(match[2]) > 0 && Number(match[3]) > 0);
  }
});

test('spec covers all cheat kinds, device cohorts, holdout rules and approval status', () => {
  for (const kind of CHEAT_KINDS) assert.match(spec, new RegExp(`\`${kind}\``));
  for (const cohort of ['ios-flagship', 'ios-older', 'android-mid', 'android-low']) {
    assert.match(spec, new RegExp(`\`${cohort}\``));
  }
  assert.match(spec, /holdout-vMAJOR\.MINOR/);
  assert.match(spec, /consent\.scope === 'study'/);
  assert.match(spec, /provenance\.source === 'pipeline'/);
  assert.match(spec, /synthetic[\s\S]*never/);
  assert.match(spec, /Double-blind labelling/i);
  assert.match(spec, /awaiting Persia's approval/i);
});

test('Wilson 95% upper bound math matches the n=300 sample-size claim', () => {
  assert.ok(wilsonUpper95(1, 300) < 0.02);
  assert.ok(wilsonUpper95(2, 300) > 0.02);
});
