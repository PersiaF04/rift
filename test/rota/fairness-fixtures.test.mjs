import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const data = JSON.parse(await readFile(new URL('../../fixtures/rota/fairness.json', import.meta.url), 'utf8'));
const cmpId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function planFairWeek({ weekIndex, members, chores }, windowWeeks) {
  if (chores.length === 0) return { status: 'ok', assignments: {} };
  if (members.length === 0) return { status: 'infeasible', reason: 'no_members', assignments: {} };
  if (members.every((m) => m.availableDays === 0)) return { status: 'infeasible', reason: 'no_available_members', assignments: {} };
  const start = Math.max(0, weekIndex - windowWeeks + 1);
  const sorted = [...members].sort(cmpId);
  const shift = ((weekIndex % sorted.length) + sorted.length) % sorted.length;
  const order = [...sorted.slice(shift), ...sorted.slice(0, shift)];
  const prior = Object.fromEntries(order.map((m) => {
    const h = m.history.filter((r) => r.week >= start && r.week < weekIndex);
    return [m.id, { load: h.reduce((s, r) => s + r.load, 0), avail: h.reduce((s, r) => s + r.availableDays, 0) + m.availableDays }];
  }));
  const E = Object.values(prior).reduce((s, p) => s + p.load, 0) + chores.reduce((s, c) => s + c.effort, 0);
  const A = Object.values(prior).reduce((s, p) => s + p.avail, 0);
  const roundedTargets = Object.fromEntries(order.map((m) => [m.id, Math.floor((E * prior[m.id].avail) / A)]));
  const rem = E - Object.values(roundedTargets).reduce((s, v) => s + v, 0);
  [...order].sort((a, b) => ((E * prior[b.id].avail) % A) - ((E * prior[a.id].avail) % A))
    .slice(0, rem).forEach((m) => { roundedTargets[m.id] += 1; });

  const loadsAfter = Object.fromEntries(order.map((m) => [m.id, prior[m.id].load]));
  const weekLoad = Object.fromEntries(order.map((m) => [m.id, 0]));
  const assignments = {};
  const unassigned = [];
  for (const c of [...chores].sort((a, b) => b.effort - a.effort || cmpId(a, b))) {
    const eligible = order.filter((m) => m.availableDays > 0 && (m.maxEffort === undefined || weekLoad[m.id] + c.effort <= m.maxEffort));
    if (eligible.length === 0) { unassigned.push(c.id); continue; }
    eligible.sort((a, b) => (loadsAfter[a.id] * A - E * prior[a.id].avail) - (loadsAfter[b.id] * A - E * prior[b.id].avail) || weekLoad[a.id] - weekLoad[b.id]);
    const pick = eligible[0].id;
    assignments[c.id] = pick;
    loadsAfter[pick] += c.effort;
    weekLoad[pick] += c.effort;
  }
  if (unassigned.length > 0) return { status: 'infeasible', reason: 'capacity_exceeded', unassigned, assignments: {} };
  return { status: 'ok', roundedTargets, assignments, loadsAfter };
}

test('rota fairness fixtures match the normative rules and conserve effort', () => {
  assert.equal(data.windowWeeks, 4);
  for (const c of data.cases) {
    const actual = planFairWeek(c, data.windowWeeks);
    assert.deepEqual(actual, c.expected, c.id);
    if (actual.status === 'ok') {
      const sum = (o) => Object.values(o).reduce((s, v) => s + v, 0);
      assert.equal(sum(actual.roundedTargets), sum(actual.loadsAfter), `${c.id} conserves effort`);
      const away = new Set(c.members.filter((m) => m.availableDays === 0).map((m) => m.id));
      for (const assignee of Object.values(actual.assignments)) assert.ok(!away.has(assignee), `${c.id} skips away member`);
    }
  }
});

test('empty chores week is feasible with no assignments', () => {
  assert.deepEqual(planFairWeek({ weekIndex: 0, members: [{ id: 'ali', availableDays: 7, history: [] }], chores: [] }, 4), { status: 'ok', assignments: {} });
});
