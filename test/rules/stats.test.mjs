import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  STATS,
  STAT_MAPPINGS,
  XP_TABLE,
  emptyStats,
  statsForTask,
  applyStatDelta,
  applyTaskStats,
  applyRest,
  applyStatHistory,
} from '../../packages/rules/src/index.ts';

const taskTypes = Object.keys(XP_TABLE);
const efforts = [1, 2, 3];
const progressionFixture = JSON.parse(
  readFileSync(new URL('../../packages/rules/fixtures/progression.json', import.meta.url), 'utf8'),
);

// Deterministic PRNG (mulberry32) so property tests are reproducible.
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('every task kind maps to primary (+effort) and secondary (+1) stats matching E4 spec fixtures', () => {
  assert.deepEqual(Object.keys(STAT_MAPPINGS).sort(), [...taskTypes].sort());
  const reached = new Set();
  for (const kind of taskTypes) {
    const { primary, secondary } = STAT_MAPPINGS[kind];
    assert.notEqual(primary, secondary, `${kind} primary and secondary must differ`);
    assert.equal(primary, progressionFixture.statMappings[kind].primary.toLowerCase());
    assert.equal(secondary, progressionFixture.statMappings[kind].secondary.toLowerCase());
    reached.add(primary);
    reached.add(secondary);
    for (const effort of efforts) {
      const delta = statsForTask(kind, effort);
      assert.equal(delta[primary], effort);
      assert.equal(delta[secondary], 1);
      for (const stat of STATS) {
        if (stat !== primary && stat !== secondary) assert.equal(delta[stat], 0);
      }
    }
  }
  assert.deepEqual([...reached].sort(), [...STATS].sort());
  for (const ex of progressionFixture.examples.awards) {
    const delta = statsForTask(ex.taskType, ex.effort);
    for (const [name, expected] of Object.entries(ex.expectedStats)) {
      assert.equal(delta[name.toLowerCase()], expected);
    }
  }
});

test('applyStatDelta ignores negatives, fills omitted keys, and does not mutate input', () => {
  const start = emptyStats();
  const next = applyStatDelta(start, { discipline: 3, focus: -5, vitality: 2 });
  assert.deepEqual(start, { discipline: 0, focus: 0, order: 0, knowledge: 0, vitality: 0 });
  assert.deepEqual(next, { discipline: 3, focus: 0, order: 0, knowledge: 0, vitality: 2 });
  const clamped = applyStatDelta(next, { discipline: -1, order: -2, knowledge: -3, vitality: -4 });
  assert.deepEqual(clamped, next);
  assert.deepEqual(applyStatDelta(next, {}), next);
});

test('applyRest never lowers stats for any rest duration and returns a fresh copy', () => {
  const start = applyTaskStats(emptyStats(), 'chore', 2);
  for (const days of [undefined, 0, 1, 7, 365, -3]) {
    const after = days === undefined ? applyRest(start) : applyRest(start, days);
    assert.deepEqual(after, start);
    assert.notEqual(after, start);
  }
});

test('property: stats are monotonic across arbitrary task and rest histories, and rest is invariant', () => {
  const rng = makeRng(0x52494654);
  for (let trial = 0; trial < 200; trial++) {
    const initial = Object.fromEntries(STATS.map((s) => [s, Math.floor(rng() * 50)]));
    const snapshot = { ...initial };
    const len = 1 + Math.floor(rng() * 40);
    const events = [];
    for (let i = 0; i < len; i++) {
      if (rng() < 0.4) {
        events.push({ kind: 'rest', days: Math.floor(rng() * 30) });
      } else {
        const taskType = taskTypes[Math.floor(rng() * taskTypes.length)];
        const effort = efforts[Math.floor(rng() * efforts.length)];
        events.push({ kind: 'task', taskType, effort });
      }
    }

    let prev = { ...initial };
    for (const ev of events) {
      const next = applyStatHistory(prev, [ev]);
      for (const stat of STATS) assert.ok(next[stat] >= prev[stat], `${stat} dropped`);
      prev = next;
    }

    const withRest = applyStatHistory(initial, events);
    const tasksOnly = applyStatHistory(initial, events.filter((e) => e.kind === 'task'));
    assert.deepEqual(withRest, prev);
    assert.deepEqual(withRest, tasksOnly);
    assert.deepEqual(initial, snapshot);
  }
});
