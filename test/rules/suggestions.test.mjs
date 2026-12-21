import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SUGGESTIONS,
  isPlayersRotaChore,
  rankRiftSuggestions,
  scoreRiftSuggestion,
} from '../../packages/rules/src/index.ts';

const TYPES = ['chore', 'study', 'workout', 'reading', 'coding'];
const ENERGIES = ['low', 'medium', 'high'];
const PLAYERS = ['p1', 'p2', 'p3'];

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function genCase(rng, index) {
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const count = Math.floor(rng() * 12);
  const ctx = { playerId: pick(PLAYERS), day: Math.floor(rng() * 7), energy: pick(ENERGIES) };
  const candidates = Array.from({ length: count }, (_, i) => ({
    id: `r-${index}-${i}`,
    taskType: pick(TYPES),
    effort: 1 + Math.floor(rng() * 3),
    waitingMinutes: Math.floor(rng() * 2000),
    ...(rng() < 0.4 ? { rotaTurn: { memberId: pick(PLAYERS), day: Math.floor(rng() * 7) } } : {}),
  }));
  return { candidates, ctx };
}

test('property: cap at 3, rota-turn chores first on player day, pure, deterministic, idempotent', () => {
  const rng = makeRng(0x51f72026);
  for (let trial = 0; trial < 200; trial++) {
    const { candidates, ctx } = genCase(rng, trial);
    const snapshot = candidates.map((c) => c.id);
    const ranked = rankRiftSuggestions(candidates, ctx);

    assert.equal(ranked.length, Math.min(candidates.length, MAX_SUGGESTIONS));
    assert.deepEqual(candidates.map((c) => c.id), snapshot, 'input must not be mutated');

    const rotaCount = candidates.filter((c) => isPlayersRotaChore(c, ctx)).length;
    const expectedRotaPrefix = Math.min(rotaCount, MAX_SUGGESTIONS);
    for (let i = 0; i < ranked.length; i++) {
      assert.equal(isPlayersRotaChore(ranked[i], ctx), i < expectedRotaPrefix);
      if (i > 0) assert.ok(scoreRiftSuggestion(ranked[i - 1], ctx) >= scoreRiftSuggestion(ranked[i], ctx));
    }

    const reversed = [...candidates].reverse();
    assert.deepEqual(rankRiftSuggestions(reversed, ctx).map((c) => c.id), ranked.map((c) => c.id));
    assert.deepEqual(rankRiftSuggestions(ranked, ctx).map((c) => c.id), ranked.map((c) => c.id));
  }
});

test('property: monotonic in waiting time and energy fit', () => {
  for (const energy of ENERGIES) {
    const ctx = { playerId: 'p1', day: 2, energy };
    for (const effort of [1, 2, 3]) {
      const older = { id: 'a', taskType: 'study', effort, waitingMinutes: 300 };
      const newer = { id: 'b', taskType: 'study', effort, waitingMinutes: 30 };
      assert.ok(scoreRiftSuggestion(older, ctx) > scoreRiftSuggestion(newer, ctx));
    }
  }
  const lowCtx = { playerId: 'p1', day: 2, energy: 'low' };
  const small = { id: 'small', taskType: 'chore', effort: 1, waitingMinutes: 0 };
  const large = { id: 'large', taskType: 'chore', effort: 3, waitingMinutes: 1440 };
  assert.deepEqual(rankRiftSuggestions([large, small], lowCtx).map((c) => c.id), ['small', 'large']);
});

test('edge cases: rota day/member/taskType boundaries, invalid wait, tie-breaking', () => {
  const ctx = { playerId: 'p1', day: 3, energy: 'medium' };
  const mineToday = { id: 'c1', taskType: 'chore', effort: 3, waitingMinutes: 0, rotaTurn: { memberId: 'p1', day: 3 } };
  const otherDay = { id: 'c2', taskType: 'chore', effort: 2, waitingMinutes: 500, rotaTurn: { memberId: 'p1', day: 4 } };
  const otherMember = { id: 'c3', taskType: 'chore', effort: 2, waitingMinutes: 500, rotaTurn: { memberId: 'p2', day: 3 } };
  const nonChore = { id: 'c4', taskType: 'coding', effort: 2, waitingMinutes: 500, rotaTurn: { memberId: 'p1', day: 3 } };
  assert.equal(rankRiftSuggestions([otherDay, otherMember, nonChore, mineToday], ctx)[0].id, 'c1');

  const neg = { id: 'z', taskType: 'reading', effort: 1, waitingMinutes: -50 };
  const nan = { id: 'a', taskType: 'reading', effort: 1, waitingMinutes: Number.NaN };
  const high = { id: 'm', taskType: 'reading', effort: 3, waitingMinutes: 0 };
  assert.deepEqual(rankRiftSuggestions([high, neg, nan], ctx).map((c) => c.id), ['a', 'z', 'm']);
  assert.equal(rankRiftSuggestions([nan, { ...nan }], ctx).length, 2);
});
