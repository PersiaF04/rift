import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryFriendStore, listFriends } from '../../services/api/src/modules/social/friends.ts';
import { createFriendLink, redeemFriendLink, createMemoryFriendLinkStore } from '../../services/api/src/modules/social/friend-links.ts';

function mk() {
  let t = Date.parse('2026-12-21T15:00:00.000Z');
  const blocks = new Set();
  const friends = createMemoryFriendStore();
  const blockPort = { async isBlockedEitherWay(a, b) { return blocks.has(`${a}\0${b}`) || blocks.has(`${b}\0${a}`); } };
  return {
    block: (a, b) => blocks.add(`${a}\0${b}`),
    advance: (ms) => { t += ms; },
    linkDeps: { links: createMemoryFriendLinkStore(), friends, blocks: blockPort, now: () => t },
    friendDeps: { store: friends, handles: { async findByHandle() { return null; } }, blocks: blockPort, now: () => t },
  };
}

test('friend link connects immediately, is single-use, expires, and retries idempotently', async () => {
  const { linkDeps, friendDeps, advance } = mk();
  const link = await createFriendLink(linkDeps, 'p1', 1000);
  const first = await redeemFriendLink(linkDeps, { idempotencyKey: 'rk1', redeemerId: 'p2', token: link.token, privacy: 'minimal' });
  assert.equal(first.status, 'accepted');
  assert.deepEqual(await redeemFriendLink(linkDeps, { idempotencyKey: 'rk1', redeemerId: 'p2', token: link.token }), first);
  assert.deepEqual(await listFriends(friendDeps, 'p1'), [{ friendId: 'p2', myPrivacy: 'summary', theirPrivacy: 'minimal' }]);
  await assert.rejects(() => redeemFriendLink(linkDeps, { idempotencyKey: 'rk2', redeemerId: 'p3', token: link.token }), /invalid or expired/);
  const exp = await createFriendLink(linkDeps, 'p1', 1000);
  advance(1000);
  await assert.rejects(() => redeemFriendLink(linkDeps, { idempotencyKey: 'rk3', redeemerId: 'p3', token: exp.token }), /invalid or expired/);
});

test('blocked users cannot redeem links in either direction and do not burn the link', async () => {
  const { linkDeps, block } = mk();
  block('p1', 'p2');
  const link = await createFriendLink(linkDeps, 'p1');
  await assert.rejects(() => redeemFriendLink(linkDeps, { idempotencyKey: 'b1', redeemerId: 'p2', token: link.token }), /invalid or expired/);
  assert.equal((await redeemFriendLink(linkDeps, { idempotencyKey: 'b2', redeemerId: 'p3', token: link.token })).status, 'accepted');
});

test('self-redemption and invalid inputs fail loudly without burning the link', async () => {
  const { linkDeps } = mk();
  const link = await createFriendLink(linkDeps, 'p1');
  await assert.rejects(() => redeemFriendLink(linkDeps, { idempotencyKey: 's1', redeemerId: 'p1', token: link.token }), /cannot friend self/);
  await assert.rejects(() => redeemFriendLink(linkDeps, { idempotencyKey: 's3', redeemerId: 'p2', token: 'no-such-token' }), /invalid or expired/);
  await assert.rejects(() => redeemFriendLink(linkDeps, { idempotencyKey: ' ', redeemerId: 'p2', token: link.token }), /idempotencyKey/);
  await assert.rejects(() => redeemFriendLink(linkDeps, { idempotencyKey: 's2', redeemerId: 'p2', token: link.token, privacy: 'bad' }), /unknown privacy/);
  assert.equal((await redeemFriendLink(linkDeps, { idempotencyKey: 's3', redeemerId: 'p2', token: link.token })).status, 'accepted');
});
