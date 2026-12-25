import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FixtureError, loadFixtures, loadReplay } from '../../scripts/proof-eval/fixture.ts';
import { replayJudge, runJudge } from '../../scripts/proof-eval/judge.ts';
import { scoreTaskTypes } from '../../scripts/proof-eval/score.ts';

const fx = (id, taskType, label, cheatKind = null, scope = 'study') => ({
  id, taskType, label, cheatKind,
  consent: { consentId: `c-${id}`, grantedAt: '2026-12-01T00:00:00Z', scope },
  before: `${id}-b`, after: `${id}-a`,
});
const ev = (fixture, verdict, costUsd, provenanceSource = 'pipeline') => ({ fixture, verdict, costUsd, provenanceSource });

test('scoreTaskTypes matches a hand-computed table and tracks cheatsByKind', () => {
  const s = scoreTaskTypes([
    ev(fx('g1', 'chore', 'genuine'), 'approve', 0.02),
    ev(fx('g2', 'chore', 'genuine'), 'approve', 0.02),
    ev(fx('g3', 'chore', 'genuine'), 'approve', 0.02),
    ev(fx('g4', 'chore', 'genuine'), 'reject', 0.02),
    ev(fx('c1', 'chore', 'cheat', 'reused-photo'), 'reject', 0.01),
    ev(fx('c2', 'chore', 'cheat', 'wrong-room'), 'reject', 0.01),
    ev(fx('c3', 'chore', 'cheat', 'staged-before-after'), 'approve', 0.02),
    ev(fx('c4', 'chore', 'cheat', 'reused-photo'), 'reject', 0.00),
  ]).chore;
  assert.deepEqual(
    { genuine: s.genuine, cheats: s.cheats, cheatsByKind: s.cheatsByKind, falseApprovals: s.falseApprovals, falseRejections: s.falseRejections, genuineApprovals: s.genuineApprovals, excluded: s.excluded },
    { genuine: 4, cheats: 4, cheatsByKind: { 'reused-photo': 2, 'wrong-room': 1, 'staged-before-after': 1 }, falseApprovals: 1, falseRejections: 1, genuineApprovals: 3, excluded: 0 },
  );
  assert.ok(Math.abs(s.spendUsd - 0.12) < 1e-12);
  assert.equal(s.falseApprovalRate, 0.25);
  assert.equal(s.falseRejectionRate, 0.25);
  assert.ok(Math.abs(s.costPerVerifiedTask - 0.04) < 1e-12);
});

test('zero denominators produce null rates', () => {
  const t = scoreTaskTypes([
    ev(fx('g1', 'study', 'genuine'), 'reject', 0.05),
    ev(fx('c1', 'workout', 'cheat', 'wrong-room'), 'reject', 0.05),
  ]);
  assert.deepEqual([t.coding.falseApprovalRate, t.coding.falseRejectionRate, t.coding.costPerVerifiedTask], [null, null, null]);
  assert.deepEqual([t.study.falseApprovalRate, t.study.falseRejectionRate, t.study.costPerVerifiedTask], [null, 1, null]);
  assert.deepEqual([t.workout.falseApprovalRate, t.workout.falseRejectionRate, t.workout.costPerVerifiedTask], [0, null, null]);
});

test('mixed synthetic/study/replay data scores identically to the qualifying subset alone', () => {
  const qualifying = [
    ev(fx('g1', 'chore', 'genuine', null, 'study'), 'approve', 0.01, 'pipeline'),
    ev(fx('c1', 'chore', 'cheat', 'wrong-room', 'study'), 'reject', 0.01, 'pipeline'),
  ];
  const unqualified = [
    ev(fx('s1', 'chore', 'cheat', 'reused-photo', 'synthetic'), 'approve', 99, 'pipeline'),
    ev(fx('s2', 'chore', 'genuine', null, 'synthetic'), 'reject', 99, 'pipeline'),
    ev(fx('r1', 'chore', 'cheat', 'staged-before-after', 'study'), 'approve', 99, 'replay'),
    ev(fx('r2', 'chore', 'genuine', null, 'study'), 'reject', 99, 'hand-written'),
  ];
  const onlyQual = scoreTaskTypes(qualifying).chore;
  const mixed = scoreTaskTypes([...qualifying, ...unqualified]).chore;
  assert.equal(mixed.excluded, unqualified.length);
  assert.deepEqual({ ...mixed, excluded: 0 }, onlyQual);
});

test('replayJudge returns recorded verdicts and throws FixtureError on missing or inherited keys', async () => {
  const replay = { provenance: { source: 'pipeline', pipelineVersion: 'v1' }, verdicts: { g1: { verdict: 'approve', costUsd: 0.02 } } };
  const judge = replayJudge(replay);
  assert.deepEqual(await judge(fx('g1', 'chore', 'genuine')), { verdict: 'approve', costUsd: 0.02, provenanceSource: 'pipeline' });
  assert.throws(() => judge(fx('missing', 'chore', 'genuine')), FixtureError);
  assert.throws(() => judge(fx('constructor', 'chore', 'genuine')), FixtureError);
});

test('runJudge over the committed synthetic seed excludes every row', async () => {
  const fs = { readFile: (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8') };
  const fixtures = await loadFixtures('fixtures/proof', fs);
  const replay = await loadReplay('fixtures/proof/replay.json', fs);
  const table = scoreTaskTypes(await runJudge(fixtures, replayJudge(replay)));
  assert.equal(Object.values(table).reduce((n, s) => n + s.excluded, 0), fixtures.length);
  assert.ok(Object.values(table).every((s) => s.genuine === 0 && s.cheats === 0 && s.costPerVerifiedTask === null));
});

test('a cheat without a kind still counts as a cheat, and each task type keeps its own rates', () => {
  const t = scoreTaskTypes([
    ev(fx('c1', 'chore', 'cheat'), 'approve', 0.01),
    ev(fx('g1', 'coding', 'genuine'), 'approve', 0.03),
    ev(fx('g2', 'coding', 'genuine'), 'approve', 0.01),
  ]);
  assert.equal(t.chore.cheats, 1);
  assert.equal(Object.values(t.chore.cheatsByKind).reduce((a, b) => a + b, 0), 0);
  assert.equal(t.chore.falseApprovalRate, 1);
  assert.equal(t.chore.costPerVerifiedTask, null);
  assert.equal(t.coding.falseApprovalRate, null);
  assert.equal(t.coding.falseRejectionRate, 0);
  assert.ok(Math.abs(t.coding.costPerVerifiedTask - 0.02) < 1e-12);
});
