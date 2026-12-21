import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { XP_TABLE, xpFor, RANK_THRESHOLDS, trialEligibility, xpToNextRank, applyAward } from '../../packages/rules/src/index.ts';

const spec = readFileSync(new URL('../../docs/prd/progression.md', import.meta.url), 'utf8');
const fx = JSON.parse(readFileSync(new URL('../../packages/rules/fixtures/progression.json', import.meta.url), 'utf8'));

test('progression fixture matches XP_TABLE and RANK_THRESHOLDS in packages/rules', () => {
  assert.deepEqual(fx.xpTable, XP_TABLE);
  assert.deepEqual(fx.rankThresholds, RANK_THRESHOLDS);
  assert.equal(fx.appealOverturnCanDemote, false);
});

test('progression.md specifies all task types, proof kinds, stats, ranks and caps', () => {
  for (const t of Object.keys(XP_TABLE)) assert.match(spec, new RegExp(`\`${t}\``));
  for (const p of Object.keys(fx.proofMultipliers)) assert.match(spec, new RegExp(`\`${p}\``));
  for (const s of ['Discipline', 'Focus', 'Order', 'Knowledge', 'Vitality']) assert.match(spec, new RegExp(`\`${s}\``));
  for (const r of Object.keys(RANK_THRESHOLDS)) assert.match(spec, new RegExp(`\\|\\s*\`${r}\`\\s*\\|\\s*${RANK_THRESHOLDS[r]}\\s*\\|`));
  assert.match(spec, /72 hours/);
  assert.match(spec, /24-hour/);
  assert.match(spec, /2 per ISO week/);
  assert.match(spec, /1 return bonus per 14 days/);
  assert.match(spec, /Overturned appeals never demote rank/i);
});

test('worked example 1: XP x proof strength x stat deltas', () => {
  for (const ex of fx.examples.awards) {
    const mult = fx.proofMultipliers[ex.proofKind][ex.gateOpen ? 'gateOpen' : 'gateClosed'];
    assert.equal(Math.round(xpFor(ex.taskType, ex.effort) * mult), ex.expectedXp);
    const map = fx.statMappings[ex.taskType];
    assert.deepEqual({ [map.primary]: ex.effort, [map.secondary]: 1 }, ex.expectedStats);
  }
});

test('worked examples 2-4: trial eligibility/retry, rest/return caps, overturned appeal no demotion', () => {
  const { trialJourney: tj, caps, overturnedAppeal: oa } = fx.examples;
  assert.equal(trialEligibility({ ...tj.start, openTrial: false }).reason, 'below_threshold');
  assert.equal(xpToNextRank(tj.start.rank, tj.start.totalXp), 1);
  const afterRest = applyAward(tj.start, tj.restXp);
  assert.equal(afterRest.totalXp, tj.afterRest.totalXp);
  assert.equal(trialEligibility({ ...afterRest, openTrial: false }).eligible, tj.afterRest.eligible);
  assert.equal(tj.expiredAtHour + fx.trial.retryCooldownHours, tj.retryAvailableAtHour);

  const ret = caps.returnAfter4Days;
  const bonus = ret.inactiveDays >= fx.returnBonus.minInactiveDays && ret.daysSinceLastReturn >= fx.returnBonus.cooldownDays ? fx.returnBonus.xp : 0;
  assert.equal(xpFor(ret.taskType, ret.effort) + bonus, ret.expectedXp);
  assert.equal(caps.returnBlockedAt7Days.daysSinceLastReturn < fx.returnBonus.cooldownDays ? 0 : fx.returnBonus.xp, caps.returnBlockedAt7Days.expectedBonus);

  const afterXp = Math.max(0, oa.before.totalXp - oa.revoked.xp);
  assert.equal(afterXp, oa.after.totalXp);
  assert.equal(oa.after.rank, oa.before.rank);
  assert.equal(xpToNextRank(oa.after.rank, afterXp), oa.after.xpToNextRank);
});
