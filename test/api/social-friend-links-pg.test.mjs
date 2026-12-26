import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryFriendStore, listFriends } from '../../services/api/src/modules/social/friends.ts';
import { createFriendLink, redeemFriendLink } from '../../services/api/src/modules/social/friend-links.ts';
import { createPgFriendLinkStore, createPgFriendStore } from '../../services/api/src/modules/social/index.ts';
import { dbIdempotency, inIdempotentTx } from '../../services/api/src/idempotency.ts';
import { freshDb, skip } from './helper.mjs';

const T0 = Date.parse('2026-12-21T15:00:00.000Z');

test('postgres: a link round-trips, consumes once, and an expired or unknown link consumes nothing', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const links = createPgFriendLinkStore(db);
  await links.insertLink({ token: 'tok-1', creatorId: 'p1', expiresAt: T0 + 1000, usedAt: null, usedBy: null });
  assert.deepEqual(await links.getLink('tok-1'), { token: 'tok-1', creatorId: 'p1', expiresAt: T0 + 1000, usedAt: null, usedBy: null });
  await assert.rejects(links.insertLink({ token: 'tok-1', creatorId: 'p9', expiresAt: T0, usedAt: null, usedBy: null }), /duplicate key/);
  assert.equal(await links.consumeLink('tok-1', 'p2', T0 + 1000), null, 'expired at its expiry instant');
  const used = await links.consumeLink('tok-1', 'p2', T0 + 999);
  assert.deepEqual(used, { token: 'tok-1', creatorId: 'p1', expiresAt: T0 + 1000, usedAt: T0 + 999, usedBy: 'p2' });
  assert.equal(await links.consumeLink('tok-1', 'p3', T0 + 999), null, 'single use');
  assert.deepEqual(await links.getLink('tok-1'), used);
  assert.equal(await links.getLink('nope'), null);
  assert.equal(await links.consumeLink('nope', 'p2', T0), null);
});

test('postgres: two redeemers racing for one link: exactly one consumes it', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const links = createPgFriendLinkStore(db);
  await links.insertLink({ token: 'race', creatorId: 'p1', expiresAt: T0 + 60_000, usedAt: null, usedBy: null });
  const wins = await Promise.all(['p2', 'p3', 'p4', 'p5'].map((p) => links.consumeLink('race', p, T0)));
  assert.equal(wins.filter(Boolean).length, 1);
  assert.equal((await links.getLink('race')).usedBy, wins.find(Boolean).usedBy);
});

test('postgres: createFriendLink and redeemFriendLink connect two players through the stored link', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const friends = createMemoryFriendStore(), blocks = { async isBlockedEitherWay() { return false; } };
  const deps = { links: createPgFriendLinkStore(db), friends, blocks, now: () => T0, random: () => 'tok-flow' };
  const link = await createFriendLink(deps, 'p1', 1000);
  assert.deepEqual(await deps.links.getLink('tok-flow'), link);
  const first = await redeemFriendLink(deps, { idempotencyKey: 'rk1', redeemerId: 'p2', token: link.token, privacy: 'minimal' });
  assert.deepEqual(await redeemFriendLink(deps, { idempotencyKey: 'rk1', redeemerId: 'p2', token: link.token }), first);
  await assert.rejects(redeemFriendLink(deps, { idempotencyKey: 'rk2', redeemerId: 'p3', token: link.token }), /invalid or expired/);
  assert.deepEqual(await listFriends({ store: friends, blocks, handles: {}, now: () => T0 }, 'p1'), [{ friendId: 'p2', myPrivacy: 'summary', theirPrivacy: 'minimal' }]);
});

async function keyedRedeem(t) {
  const { db, done } = await freshDb();
  t.after(done);
  const keyed = inIdempotentTx(db), idem = dbIdempotency(db);
  const deps = {
    links: createPgFriendLinkStore(keyed), friends: createPgFriendStore(keyed),
    blocks: { async isBlockedEitherWay() { return false; } }, now: () => T0, random: () => 'tok-keyed',
  };
  await createFriendLink(deps, 'p1', 60_000);
  const redeem = (d, key) => idem('friend-links.redeem', key, () => redeemFriendLink(d, { idempotencyKey: key, redeemerId: 'p2', token: 'tok-keyed' }));
  return { db, deps, redeem };
}

test('postgres: in a keyed route the Postgres friend store joins the key\'s transaction, so consume and friendship commit together', { skip }, async (t) => {
  const { db, deps, redeem } = await keyedRedeem(t);
  const { response, replayed } = await redeem(deps, 'rk-keyed');
  assert.deepEqual([response.playerA, response.playerB, response.status, replayed], ['p1', 'p2', 'accepted', false]);
  assert.equal((await deps.links.getLink('tok-keyed')).usedBy, 'p2');
  assert.deepEqual((await db.query('SELECT status FROM friendships')).rows, [{ status: 'accepted' }]);
  assert.equal((await redeem(deps, 'rk-keyed')).replayed, true);
});

test('postgres: in a keyed route a failed friendship write rolls back the consume, so the link can still be redeemed', { skip }, async (t) => {
  const { db, deps, redeem } = await keyedRedeem(t);
  const failing = { ...deps, friends: { ...deps.friends, async upsertFriendship(rec) { await deps.friends.upsertFriendship(rec); throw new Error('boom'); } } };
  await assert.rejects(redeem(failing, 'rk-fail'), /boom/);
  assert.equal((await deps.links.getLink('tok-keyed')).usedAt, null, 'the consume rolled back with the friendship');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM friendships')).rows[0].n, 0);
  assert.equal((await redeem(deps, 'rk-retry')).response.status, 'accepted');
});
