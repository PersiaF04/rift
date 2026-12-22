import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planWindowWeek, fairnessDeviation } from '../../packages/rules/src/index.ts';

const data = JSON.parse(readFileSync(new URL('../../fixtures/rota/fairness.json', import.meta.url), 'utf8'));

test('planWindowWeek matches every fairness fixture', () => {
  for (const c of data.cases) {
    assert.deepEqual(planWindowWeek({ weekIndex: c.weekIndex, members: c.members, chores: c.chores }), c.expected, c.id);
  }
});

test('infeasible cases write nothing', () => {
  const chores = [{ id: 'a', effort: 2 }];
  assert.deepEqual(planWindowWeek({ weekIndex: 0, members: [], chores }), { status: 'infeasible', reason: 'no_members', assignments: {} });
  const away = [{ id: 'x', availableDays: 0, history: [] }];
  assert.equal(planWindowWeek({ weekIndex: 0, members: away, chores }).reason, 'no_available_members');
  const small = [{ id: 'x', availableDays: 7, history: [], maxEffort: 1 }];
  const r = planWindowWeek({ weekIndex: 0, members: small, chores });
  assert.deepEqual([r.reason, r.unassigned, r.assignments], ['capacity_exceeded', ['a'], {}]);
});

test('five-person house stays within 10% over 4 weeks with one member away, and no catch-up on return', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const chores = [3, 3, 2, 2, 2, 1, 1, 1, 1, 1].map((effort, i) => ({ id: `c${i}`, effort }));
  const hist = Object.fromEntries(ids.map((id) => [id, []]));
  const days = (id, w) => (id === 'e' && w === 1 ? 0 : id === 'd' && w === 2 ? 3 : 7);
  const week = (w) => {
    const members = ids.map((id) => ({ id, availableDays: days(id, w), history: hist[id] }));
    const p = planWindowWeek({ weekIndex: w, members, chores });
    assert.equal(p.status, 'ok');
    for (const id of ids) hist[id].push({ week: w, load: chores.filter((c) => p.assignments[c.id] === id).reduce((s, c) => s + c.effort, 0), availableDays: days(id, w) });
    return p;
  };
  for (let w = 0; w < 4; w++) {
    const p = week(w);
    if (w === 1) assert.ok(!Object.values(p.assignments).includes('e'), 'away member gets nothing');
  }
  const dev = fairnessDeviation(ids.map((id) => ({ load: hist[id].reduce((s, r) => s + r.load, 0), avail: hist[id].reduce((s, r) => s + r.availableDays, 0) })));
  assert.ok(dev <= 0.1, `deviation ${dev}`);
  const back = week(4); // e returns: not handed a catch-up pile
  const eLoad = chores.filter((c) => back.assignments[c.id] === 'e').reduce((s, c) => s + c.effort, 0);
  assert.ok(eLoad <= 6, `e load ${eLoad}`);
});

test('fairnessDeviation handles empty availability', () => {
  assert.equal(fairnessDeviation([{ load: 0, avail: 0 }]), 0);
});
