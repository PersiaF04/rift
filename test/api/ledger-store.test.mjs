import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryLedgerStore, createPgLedgerStore, narratePanel } from '../../services/api/src/ledger/index.ts';
import { freshDb, skip } from './helper.mjs';

const panel = narratePanel({ eventId: 'e1', kind: 'rift.cleared', headline: 'Cleared: Desk', imageRef: null, impact: true, slots: { title: 'Desk', xp: 30 } });
const ledger = (id, weekId, playerId = 'p1') => ({ id, playerId, weekId, panels: [panel], createdAt: '2026-12-20T22:00:00.000Z' });

// The same sequence on both stores, so the Postgres one keeps the memory one's semantics.
async function behavesLikeALedgerStore(store) {
  assert.equal(await store.latest('p1'), null, 'no ledger before the first week');
  assert.deepEqual(await store.save(ledger('led-1', '2026-W51')), ledger('led-1', '2026-W51'));
  await store.save(ledger('led-0', '2026-W49'));
  await store.save(ledger('other', '2026-W52', 'p2'));
  assert.equal((await store.latest('p1'))?.id, 'led-1', 'the newest week, not the newest save');
  await store.save(ledger('led-2', '2026-W51'));
  assert.equal(await store.getById('led-1'), null, 'a new id replaces the week');
  assert.deepEqual(await store.getByPlayerWeek('p1', '2026-W51'), ledger('led-2', '2026-W51'));
  await store.save(ledger('led-3', '2027-W01'));
  assert.equal((await store.latest('p1'))?.id, 'led-3', 'across the year end');
  assert.equal(await store.deleteByPlayer('p1'), 3);
  assert.equal(await store.latest('p1'), null);
  assert.equal((await store.latest('p2'))?.id, 'other', "another player's ledger stays");
}

test('memory: one ledger a week, and latest is the newest week', () => behavesLikeALedgerStore(createMemoryLedgerStore()));

test('postgres: the same semantics, panels round-trip as jsonb', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const store = createPgLedgerStore(db);
  await behavesLikeALedgerStore(store);
  await store.save(ledger('shared', '2026-W50'));
  await db.query("INSERT INTO ledger_share_links (token, ledger_id, player_id, visibility, expires_at) VALUES ('t1', 'shared', 'p1', 'unlisted', now())");
  await store.save(ledger('regen', '2026-W50'));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM ledger_share_links')).rows[0].n, 0, "the replaced ledger's links go with it");
  await assert.rejects(store.save(ledger('regen', '2026-W50', 'p2')), /another player or week/);

  // A re-save under the same id updates the panels and time in place, so its share links stay.
  await db.query("INSERT INTO ledger_share_links (token, ledger_id, player_id, visibility, expires_at) VALUES ('t2', 'regen', 'p1', 'unlisted', now())");
  const changed = { ...ledger('regen', '2026-W50'), panels: [{ ...panel, narration: 'Redrawn.' }], createdAt: '2026-12-21T08:00:00.000Z' };
  assert.deepEqual(await store.save(changed), changed);
  assert.deepEqual(await store.getById('regen'), changed);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ledger_share_links WHERE token = 't2'")).rows[0].n, 1);
});

test('postgres: two overlapping saves for one week leave exactly one ledger, and the loser writes nothing', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const store = createPgLedgerStore(db);
  for (let round = 0; round < 5; round++) {
    const week = `2026-W${String(40 + round)}`;
    const results = await Promise.allSettled([store.save(ledger(`a${round}`, week)), store.save(ledger(`b${round}`, week))]);
    assert.ok(results.some((r) => r.status === 'fulfilled'), 'one save lands');
    for (const r of results) if (r.status === 'rejected') assert.match(String(r.reason), /duplicate key|unique/i);
    const rows = (await db.query('SELECT id FROM ledgers WHERE player_id = $1 AND week_id = $2', ['p1', week])).rows;
    assert.equal(rows.length, 1, 'never two ledgers for one week');
    assert.equal((await store.getByPlayerWeek('p1', week))?.id, rows[0].id);
  }
});
