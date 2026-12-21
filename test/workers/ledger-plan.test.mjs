import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPanelPlan, fallbackNarration, selectRedactedImage } from '../../services/workers/src/ledger/plan.ts';

test('selectRedactedImage fails closed on missing, unredacted or blank refs', () => {
  assert.equal(selectRedactedImage(undefined), null);
  assert.equal(selectRedactedImage({ ref: 'raw/face.jpg', redacted: false }), null);
  assert.equal(selectRedactedImage({ ref: '   ', redacted: true }), null);
  assert.equal(selectRedactedImage({ ref: ' redacted/desk.jpg ', redacted: true }), 'redacted/desk.jpg');
});

test('buildPanelPlan orders chronologically, strips unredacted images and marks the biggest moment', () => {
  const panels = buildPanelPlan([
    { id: 'e2', kind: 'rank.changed', at: '2026-12-19T18:00:00Z', from: 'E', to: 'D' },
    { id: 'e1', kind: 'rift.cleared', at: '2026-12-18T09:00:00Z', title: 'Desk reset', xp: 40, image: { ref: 'redacted/1.jpg', redacted: true } },
    { id: 'e3', kind: 'rift.cleared', at: '2026-12-20T11:00:00Z', title: 'Kitchen sink', xp: 60, image: { ref: 'raw/face.jpg', redacted: false } },
  ]);
  assert.deepEqual(panels.map((p) => p.eventId), ['e1', 'e2', 'e3']);
  assert.deepEqual(panels.map((p) => p.imageRef), ['redacted/1.jpg', null, null]);
  assert.deepEqual(panels.map((p) => p.impact), [false, true, false]);
  assert.equal(panels[1].headline, 'Rank E to D');
});

test('house win outranks cleared Rifts for impact; empty week yields no panels', () => {
  const panels = buildPanelPlan([
    { id: 'b1', kind: 'rift.cleared', at: '2026-12-17T08:00:00Z', title: 'LeetCode 2Sum', xp: 90 },
    { id: 'b2', kind: 'house.won', at: '2026-12-20T20:00:00Z', household: 'Oak Flat', summary: 'Cleanest rota week', image: { ref: 'redacted/oak.jpg', redacted: true } },
  ]);
  assert.deepEqual(panels.map((p) => p.impact), [false, true]);
  assert.equal(panels[1].imageRef, 'redacted/oak.jpg');
  assert.deepEqual(buildPanelPlan([]), []);
});

test('fallbackNarration gives non-empty Keeper copy for every panel kind', () => {
  const kinds = [
    { eventId: '1', kind: 'rift.cleared', headline: 'Cleared: Desk (+40 XP)', imageRef: null, impact: false },
    { eventId: '2', kind: 'rank.changed', headline: 'Rank E to D', imageRef: null, impact: true },
    { eventId: '3', kind: 'house.won', headline: 'Oak Flat: Rota win', imageRef: null, impact: false },
  ];
  for (const p of kinds) assert.ok(fallbackNarration(p).includes(p.headline));
});
