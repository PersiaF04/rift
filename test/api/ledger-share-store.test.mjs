import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryLedgerStore, createMemoryShareLinkStore, createPgLedgerStore, createPgShareLinkStore,
  createShareLink, narratePanel, resolveShareLink, revokeShareLink,
} from '../../services/api/src/ledger/index.ts';
import { freshDb, skip } from './helper.mjs';

const T0 = Date.UTC(2026, 11, 21, 9);
const panel = narratePanel({ eventId: 'e1', kind: 'house.won', headline: 'Flat 4B: fair week', imageRef: 'redacted/e1.jpg', impact: false, slots: { household: 'Flat 4B', summary: 'fair week' } });

// The same sequence on both stores, through the share functions the route will call.
async function behavesLikeAShareLinkStore(ledgers, links) {
  const clock = { t: T0 };
  const deps = { ledgers, links, now: () => clock.t, defaultTtlMs: 60_000 };
  await ledgers.save({ id: 'led-1', playerId: 'p1', weekId: '2026-W51', panels: [panel], createdAt: '2026-12-20T22:00:00.000Z' });
  const link = await createShareLink({ ...deps, random: () => 'tok-1' }, { ledgerId: 'led-1', playerId: 'p1', privacy: { hideImages: true, hideHousehold: true } });
  assert.deepEqual(await links.get('tok-1'), {
    token: 'tok-1', ledgerId: 'led-1', playerId: 'p1', privacy: { visibility: 'unlisted', hideImages: true, hideHousehold: true },
    expiresAt: T0 + 60_000, revokedAt: null, createdAt: T0,
  });
  const shown = await resolveShareLink(deps, link.token);
  assert.deepEqual([shown.ok, shown.ledger?.panels[0].imageRef, shown.ledger?.panels[0].headline], [true, null, 'Household milestone']);
  await assert.rejects(createShareLink({ ...deps, random: () => 'tok-1' }, { ledgerId: 'led-1', playerId: 'p1' }), /unique|duplicate/i);
  assert.equal(await links.get('nope'), null);
  assert.equal(await revokeShareLink(deps, 'tok-1', 'p2'), false, "only the owner revokes");
  clock.t = T0 + 1_000;
  assert.equal(await revokeShareLink(deps, 'tok-1', 'p1'), true);
  assert.equal(await revokeShareLink(deps, 'tok-1', 'p1'), false, 'a revoked link stays revoked once');
  assert.equal((await links.get('tok-1'))?.revokedAt, T0 + 1_000);
  assert.deepEqual(await resolveShareLink(deps, 'tok-1'), { ok: false, reason: 'revoked' });
}

test('memory: share links store, resolve and revoke once', () => behavesLikeAShareLinkStore(createMemoryLedgerStore(), createMemoryShareLinkStore()));

test('postgres: the same semantics; of two racing revokes exactly one wins', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const [ledgers, links] = [createPgLedgerStore(db), createPgShareLinkStore(db)];
  await behavesLikeAShareLinkStore(ledgers, links);
  await createShareLink({ ledgers, links, now: () => T0, random: () => 'tok-2' }, { ledgerId: 'led-1', playerId: 'p1' });
  const wins = await Promise.all([links.revoke('tok-2', 'p1', T0), links.revoke('tok-2', 'p1', T0)]);
  assert.deepEqual(wins.sort(), [false, true]);
  await assert.rejects(links.insert({ ...(await links.get('tok-2')), token: 'tok-3', ledgerId: 'gone' }), /foreign key/);
});
