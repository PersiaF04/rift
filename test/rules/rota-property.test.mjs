import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { planWeek, loadsAfter, applySwap } from '../../packages/rules/src/index.ts';
import { prng } from './prng.mjs';

const WEEKS = 4;

function simulate(seed, memberCount, choreCount) {
  const rnd = prng(seed);
  const members = Array.from({ length: memberCount }, (_, i) => `m${i}`);
  const chores = Array.from({ length: choreCount }, (_, i) => ({ id: `c${i}`, effort: 1 + Math.floor(rnd() * 3) }));
  let loads = {};
  let total = 0;
  for (let w = 0; w < WEEKS; w++) {
    let asg = planWeek({ members, chores, loads, weekIndex: w });
    assert.deepEqual(Object.keys(asg).sort(), chores.map((c) => c.id).sort(), `seed ${seed}: each chore once`);
    if (rnd() < 0.5) { // a random swap must keep totals consistent
      const [x, y] = [chores[Math.floor(rnd() * choreCount)].id, chores[Math.floor(rnd() * choreCount)].id];
      const s = applySwap(asg, x, y);
      if (s.ok) asg = s.assignments;
    }
    const next = loadsAfter(loads, chores, asg);
    const weekTotal = chores.reduce((s, c) => s + c.effort, 0);
    total += weekTotal;
    assert.equal(Object.values(next).reduce((s, v) => s + v, 0), total, `seed ${seed}: totals consistent`);
    loads = next;
  }
  return { loads: members.map((m) => loads[m] ?? 0), fair: total / memberCount };
}

test('nobody exceeds fair share plus the largest chore over 4 weeks (random sizes)', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const rnd = prng(seed * 7919);
    const { loads, fair } = simulate(seed, 2 + Math.floor(rnd() * 5), 3 + Math.floor(rnd() * 20));
    for (const l of loads) assert.ok(l <= fair + 3 && l >= fair - 3, `seed ${seed}: load ${l} vs fair ${fair}`);
  }
});

test('realistic household (5 members, 4 weeks, 20 chores) stays within 10% of fair share', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const { loads, fair } = simulate(seed, 5, 20);
    for (const l of loads) assert.ok(Math.abs(l - fair) <= 0.1 * fair, `seed ${seed}: load ${l} vs fair ${fair}`);
  }
});

test('src is pure: no clock, fs or fetch', () => {
  const dir = new URL('../../packages/rules/src/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const code = readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(code, /\bDate\b|node:fs|\bfetch\b|Math\.random|process\./, f);
  }
});
