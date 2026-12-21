import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addFriendByHandle, acceptFriendRequest, setFriendPrivacy,
  listFriends, findPlayerByHandle, canSeeField, createMemoryFriendStore,
} from '../../services/api/src/modules/social/friends.ts';

function mk() {
  const blocks = new Set();
  const byHandle = new Map([['alice', { id: 'p1', handle: 'alice' }], ['bob', { id: 'p2', handle: 'bob' }]]);
  return {
    block: (a, b) => blocks.add(`${a}\0${b}`),
    deps: {
      store: createMemoryFriendStore(),
      handles: { async findByHandle(h) { return byHandle.get(h) ?? null; } },
      blocks: { async isBlockedEitherWay(a, b) { return blocks.has(`${a}\0${b}`) || blocks.has(`${b}\0${a}`); } },
      now: () => Date.parse('2026-12-21T15:00:00.000Z'),
    },
  };
}

test('add by handle normalizes @handle, retries idempotently, and accepts with directional privacy', async () => {
  const { deps } = mk();
  const req = { idempotencyKey: 'k1', requesterId: 'p1', handle: ' @Bob ', privacy: 'full' };
  const first = await addFriendByHandle(deps, req);
  assert.deepEqual(await addFriendByHandle(deps, req), first);
  assert.equal(first.status, 'pending');
  assert.deepEqual(await listFriends(deps, 'p1'), []);
  await acceptFriendRequest(deps, 'p2', 'p1', 'minimal');
  assert.deepEqual(await listFriends(deps, 'p1'), [{ friendId: 'p2', myPrivacy: 'full', theirPrivacy: 'minimal' }]);
  assert.deepEqual(await listFriends(deps, 'p2'), [{ friendId: 'p1', myPrivacy: 'minimal', theirPrivacy: 'full' }]);
});

test('per-friend privacy updates directionally and gates visible fields', async () => {
  const { deps } = mk();
  await addFriendByHandle(deps, { idempotencyKey: 'k1', requesterId: 'p1', handle: 'bob' });
  await acceptFriendRequest(deps, 'p2', 'p1');
  await setFriendPrivacy(deps, 'p1', 'p2', 'full');
  await setFriendPrivacy(deps, 'p2', 'p1', 'minimal');
  assert.deepEqual(await listFriends(deps, 'p1'), [{ friendId: 'p2', myPrivacy: 'full', theirPrivacy: 'minimal' }]);
  assert.deepEqual(
    [canSeeField('minimal', 'rank'), canSeeField('minimal', 'xp'), canSeeField('summary', 'xp'), canSeeField('summary', 'ledger'), canSeeField('full', 'ledger')],
    [true, false, true, false, true],
  );
});

test('blocked users are invisible both ways across lookup, handle add, accept, privacy, and list', async () => {
  const { deps, block } = mk();
  await addFriendByHandle(deps, { idempotencyKey: 'k1', requesterId: 'p1', handle: 'bob' });
  await acceptFriendRequest(deps, 'p2', 'p1');
  block('p1', 'p2');
  assert.deepEqual([await findPlayerByHandle(deps, 'p1', 'bob'), await findPlayerByHandle(deps, 'p2', 'alice')], [null, null]);
  assert.deepEqual([await listFriends(deps, 'p1'), await listFriends(deps, 'p2')], [[], []]);
  await assert.rejects(() => setFriendPrivacy(deps, 'p1', 'p2', 'full'), /not found/);
  await assert.rejects(() => addFriendByHandle(deps, { idempotencyKey: 'b1', requesterId: 'p2', handle: 'alice' }), /not found/);
});

test('self-friending and bad inputs fail loudly', async () => {
  const { deps } = mk();
  await assert.rejects(() => addFriendByHandle(deps, { idempotencyKey: 's1', requesterId: 'p1', handle: 'alice' }), /cannot friend self/);
  await assert.rejects(() => addFriendByHandle(deps, { idempotencyKey: ' ', requesterId: 'p1', handle: 'bob' }), /idempotencyKey/);
  await assert.rejects(() => addFriendByHandle(deps, { idempotencyKey: 's2', requesterId: 'p1', handle: 'bob', privacy: 'bogus' }), /unknown privacy/);
});
