import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLedgerPanels, renderNarration } from '../../services/api/src/ledger/index.ts';

test('narration templates render Keeper voice for every panel kind and sanitize slots', () => {
  assert.deepEqual(renderNarration({ kind: 'rift_clear', title: 'Desk\nclear\tnow', xp: 40.9 }), {
    narration: 'Rift cleared: Desk clear now. +40 XP recorded.',
    impactText: 'CLEARED',
  });
  assert.deepEqual(renderNarration({ kind: 'rank_up', title: 'Trial', rank: 'd' }), {
    narration: 'Trial passed. You are now Rank d.',
    impactText: 'RANK D',
  });
  assert.deepEqual(renderNarration({ kind: 'house_win', title: 'Kitchen rota', count: 5 }), {
    narration: 'House rota closed: Kitchen rota (5 clears).',
    impactText: 'HOUSE WIN',
  });
  assert.deepEqual(renderNarration({ kind: 'week_summary', title: 'Week', count: 12, xp: 420, impact: 'surge' }), {
    narration: 'Week closed. 12 Rifts cleared for 420 XP.',
    impactText: 'SURGE',
  });
});

test('impact lettering lands on the single biggest moment (explicit, rank_up, or highest XP)', () => {
  const rankPanels = buildLedgerPanels([
    { id: 'p1', kind: 'rift_clear', title: 'Desk', xp: 80, imageRef: 'img/a.webp', redacted: true },
    { id: 'p2', kind: 'rank_up', title: 'Trial', rank: 'C', imageRef: null, redacted: true },
    { id: 'p3', kind: 'house_win', title: 'Sink', count: 4, imageRef: null, redacted: true },
  ]);
  assert.deepEqual(rankPanels.map((p) => p.impactText), [null, 'RANK C', null]);

  const xpPanels = buildLedgerPanels([
    { id: 'p1', kind: 'rift_clear', title: 'Desk', xp: 20, imageRef: null, redacted: true },
    { id: 'p2', kind: 'rift_clear', title: 'Kitchen', xp: 90, imageRef: null, redacted: true },
  ]);
  assert.deepEqual(xpPanels.map((p) => p.impactText), [null, 'CLEARED']);

  const explicit = buildLedgerPanels([
    { id: 'p1', kind: 'rift_clear', title: 'Desk', xp: 20, imageRef: null, redacted: true, biggest: true },
    { id: 'p2', kind: 'rank_up', title: 'Trial', rank: 'B', imageRef: null, redacted: true },
  ]);
  assert.deepEqual(explicit.map((p) => p.impactText), ['CLEARED', null]);
  assert.deepEqual(buildLedgerPanels([]), []);
});

test('unredacted images are rejected when building Ledger panels', () => {
  assert.throws(
    () => buildLedgerPanels([{ id: 'bad', kind: 'rift_clear', title: 'Desk', xp: 10, imageRef: 'raw.jpg', redacted: false }]),
    /unredacted/,
  );
});
