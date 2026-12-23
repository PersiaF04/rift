import test from 'node:test';
import assert from 'node:assert/strict';
import {
  narratePanel, createMemoryLedgerStore, createMemoryShareLinkStore,
  createShareLink, revokeShareLink, resolveShareLink,
} from '../../services/api/src/ledger/index.ts';

async function setup() {
  const clock = { t: 1_700_000_000_000 };
  const ledgers = createMemoryLedgerStore();
  const deps = { ledgers, links: createMemoryShareLinkStore(), now: () => clock.t, defaultTtlMs: 60_000, maxTtlMs: 120_000 };
  await ledgers.save({
    id: 'led-1', playerId: 'p1', weekId: '2026-W51', createdAt: '2026-12-20T22:00:00.000Z',
    panels: [
      narratePanel({ eventId: 'e1', kind: 'rift.cleared', headline: 'Cleared: Desk', imageRef: 'redacted/e1.jpg', impact: true, slots: { title: 'Desk', xp: 40 } }),
      narratePanel({ eventId: 'e2', kind: 'house.won', headline: 'Flat 4B: fair week', imageRef: 'redacted/e2.jpg', impact: false, slots: { household: 'Flat 4B', summary: 'fair week' } }),
    ],
  });
  return { clock, deps, ledgers };
}

test('share link resolves while valid and omits internal playerId', async () => {
  const { deps } = await setup();
  const link = await createShareLink(deps, { ledgerId: 'led-1', playerId: 'p1', privacy: { visibility: 'public' } });
  const res = await resolveShareLink(deps, link.token);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.visibility, 'public');
  assert.equal('playerId' in res.ledger, false);
  assert.equal(res.ledger.panels[0].imageRef, 'redacted/e1.jpg');
});

test('expired share link fails at the boundary and after expiry', async () => {
  const { clock, deps } = await setup();
  const link = await createShareLink(deps, { ledgerId: 'led-1', playerId: 'p1', ttlMs: 1000 });
  clock.t += 999;
  assert.equal((await resolveShareLink(deps, link.token)).ok, true);
  clock.t += 1;
  assert.deepEqual(await resolveShareLink(deps, link.token), { ok: false, reason: 'expired' });
  clock.t += 5000;
  assert.deepEqual(await resolveShareLink(deps, link.token), { ok: false, reason: 'expired' });
});

test('revoked share link stops resolving; only the owner can revoke', async () => {
  const { deps } = await setup();
  const link = await createShareLink(deps, { ledgerId: 'led-1', playerId: 'p1' });
  assert.equal(await revokeShareLink(deps, link.token, 'p2'), false);
  assert.equal((await resolveShareLink(deps, link.token)).ok, true);
  assert.equal(await revokeShareLink(deps, link.token, 'p1'), true);
  assert.equal(await revokeShareLink(deps, link.token, 'p1'), false);
  assert.deepEqual(await resolveShareLink(deps, link.token), { ok: false, reason: 'revoked' });
});

test('privacy controls strip images and household details on resolve', async () => {
  const { deps } = await setup();
  const link = await createShareLink(deps, { ledgerId: 'led-1', playerId: 'p1', privacy: { hideImages: true, hideHousehold: true } });
  const res = await resolveShareLink(deps, link.token);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.deepEqual(res.ledger.panels.map((p) => p.imageRef), [null, null]);
  assert.equal(res.ledger.panels[0].headline, 'Cleared: Desk');
  assert.equal(res.ledger.panels[1].headline, 'Household milestone');
  assert.equal(res.ledger.panels[1].narration, 'House standing updated.');
});

test('unknown tokens, deleted ledgers, non-owners, and invalid TTLs are rejected safely', async () => {
  const { clock, deps, ledgers } = await setup();
  assert.deepEqual(await resolveShareLink(deps, 'missing'), { ok: false, reason: 'not_found' });
  await assert.rejects(() => createShareLink(deps, { ledgerId: 'led-1', playerId: 'p2' }), /ledger not found/);
  await assert.rejects(() => createShareLink(deps, { ledgerId: 'led-1', playerId: 'p1', ttlMs: 0 }), /ttlMs/);
  const clamped = await createShareLink(deps, { ledgerId: 'led-1', playerId: 'p1', ttlMs: 999_999 });
  assert.equal(clamped.expiresAt, new Date(clock.t + 120_000).toISOString());
  await ledgers.deleteByPlayer('p1');
  assert.deepEqual(await resolveShareLink(deps, clamped.token), { ok: false, reason: 'not_found' });
});

test('share link defaults: configured TTL, built-in TTL when unset, and an unlisted, fully visible privacy', async () => {
  const { clock, deps } = await setup();
  const configured = await createShareLink(deps, { ledgerId: 'led-1', playerId: 'p1' });
  assert.equal(configured.expiresAt, new Date(clock.t + 60_000).toISOString());
  assert.deepEqual(configured.privacy, { visibility: 'unlisted', hideImages: false, hideHousehold: false });
  const builtIn = await createShareLink({ ...deps, defaultTtlMs: undefined, maxTtlMs: undefined }, { ledgerId: 'led-1', playerId: 'p1' });
  assert.equal(builtIn.expiresAt, new Date(clock.t + 7 * 24 * 60 * 60_000).toISOString());
  const partial = await createShareLink(deps, { ledgerId: 'led-1', playerId: 'p1', privacy: { hideImages: true } });
  assert.deepEqual(partial.privacy, { visibility: 'unlisted', hideImages: true, hideHousehold: false });
  for (const ttlMs of [NaN, -1, Infinity]) await assert.rejects(() => createShareLink(deps, { ledgerId: 'led-1', playerId: 'p1', ttlMs }), /ttlMs must be positive/);
});
