import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNarration, narratePanel, createMemoryLedgerStore } from '../../services/api/src/ledger/index.ts';

test('renderNarration fills templates for every panel kind and optional flourish', () => {
  assert.equal(renderNarration('rift.cleared', { title: 'Clear the desk', xp: 40 }), 'Rift sealed: Clear the desk. +40 XP recorded.');
  assert.equal(renderNarration('rank.changed', { from: 'E', to: 'D', flourish: 'Stand tall.' }), 'Rank E to D. The Keeper logs your ascent. Stand tall.');
  assert.equal(renderNarration('house.won', { household: 'Flat 4B', summary: 'fair rota week' }), 'Flat 4B: fair rota week.');
});

test('renderNarration strips braces/control chars, caps length, and falls back when a slot is missing', () => {
  const dirty = renderNarration('rift.cleared', { title: '{inject}\n\tDesk   ' + 'x'.repeat(100), xp: 10 });
  assert.ok(!dirty.includes('{') && !dirty.includes('}') && !dirty.includes('\n') && dirty.length < 130);
  assert.equal(renderNarration('rank.changed', { from: 'E' }), 'Rank changed. The Keeper logs your ascent.');
  assert.equal(renderNarration('rift.cleared', { title: 'Desk', xp: Number.NaN }), 'Rift sealed. Progress recorded.');
});

test('narratePanel attaches impactLabel only to the impact panel and normalizes blank imageRef', () => {
  const big = narratePanel({ eventId: 'e1', kind: 'rank.changed', headline: 'Rank E to D', imageRef: '  ', impact: true, slots: { from: 'E', to: 'D' } });
  const normal = narratePanel({ eventId: 'e2', kind: 'rift.cleared', headline: 'Cleared: Desk', imageRef: 'redacted/e2.jpg', impact: false, slots: { title: 'Desk', xp: 25 } });
  assert.equal(big.impactLabel, 'RANK UP!');
  assert.equal(big.imageRef, null);
  assert.equal(normal.impactLabel, null);
  assert.equal(normal.imageRef, 'redacted/e2.jpg');
});

test('LedgerStore upserts by (playerId, weekId), isolates copies, and deletes by player', async () => {
  const store = createMemoryLedgerStore();
  const panel = narratePanel({ eventId: 'e1', kind: 'rift.cleared', headline: 'Cleared: Desk', imageRef: null, impact: true, slots: { title: 'Desk', xp: 30 } });
  const saved = await store.save({ id: 'led-1', playerId: 'p1', weekId: '2026-W51', panels: [panel], createdAt: '2026-12-20T22:00:00.000Z' });
  saved.panels.push({ ...panel, eventId: 'mutated' });
  assert.equal((await store.getById('led-1'))?.panels.length, 1);

  await store.save({ id: 'led-2', playerId: 'p1', weekId: '2026-W51', panels: [panel], createdAt: '2026-12-20T23:00:00.000Z' });
  assert.equal(await store.getById('led-1'), null);
  assert.equal((await store.getByPlayerWeek('p1', '2026-W51'))?.id, 'led-2');
  assert.equal(await store.deleteByPlayer('p1'), 1);
  assert.equal(await store.getByPlayerWeek('p1', '2026-W51'), null);
});
