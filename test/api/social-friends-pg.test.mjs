import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptFriendRequest, addFriendByHandle, listFriends, setFriendPrivacy } from '../../services/api/src/modules/social/friends.ts';
import { createPgFriendStore } from '../../services/api/src/modules/social/index.ts';
import { freshDb, skip } from './helper.mjs';

const byHandle = new Map([['alice', { id: 'p1', handle: 'alice' }], ['bob', { id: 'p2', handle: 'bob' }], ['cara', { id: 'p3', handle: 'cara' }]]);
async function setup(t) {
  const { db, done } = await freshDb();
  t.after(done);
  const deps = {
    store: createPgFriendStore(db),
    handles: { async findByHandle(h) { return byHandle.get(h) ?? null; } },
    blocks: { async isBlockedEitherWay() { return false; } },
    now: () => Date.parse('2026-12-21T15:00:00.000Z'),
  };
  return { db, deps };
}

test('postgres: add by handle is idempotent, accept sets the accepter\'s side, privacy is directional', { skip }, async (t) => {
  const { db, deps } = await setup(t);
  const first = await addFriendByHandle(deps, { idempotencyKey: 'k1', requesterId: 'p2', handle: '@Alice', privacy: 'full' });
  assert.deepEqual(first, { playerA: 'p1', playerB: 'p2', status: 'pending', requesterId: 'p2', idempotencyKey: 'k1',
    privacyAToB: 'summary', privacyBToA: 'full', createdAt: '2026-12-21T15:00:00.000Z' });
  assert.deepEqual(await addFriendByHandle(deps, { idempotencyKey: 'k1', requesterId: 'p2', handle: 'alice', privacy: 'minimal' }), first);
  assert.deepEqual(await listFriends(deps, 'p2'), []);
  await assert.rejects(acceptFriendRequest(deps, 'p2', 'p1'), /not found/, 'the requester cannot accept their own request');
  await acceptFriendRequest(deps, 'p1', 'p2', 'minimal');
  await assert.rejects(acceptFriendRequest(deps, 'p1', 'p2'), /not found/, 'an accepted request is not pending');
  assert.deepEqual(await listFriends(deps, 'p1'), [{ friendId: 'p2', myPrivacy: 'minimal', theirPrivacy: 'full' }]);
  await setFriendPrivacy(deps, 'p2', 'p1', 'summary');
  assert.deepEqual(await listFriends(deps, 'p2'), [{ friendId: 'p1', myPrivacy: 'summary', theirPrivacy: 'minimal' }]);
  await assert.rejects(setFriendPrivacy(deps, 'p3', 'p1', 'full'), /not found/, 'no friendship, no privacy');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM friendships')).rows[0].n, 1);
});

test('postgres: requests both ways make one accepted friendship with each side\'s privacy', { skip }, async (t) => {
  const { deps } = await setup(t);
  await addFriendByHandle(deps, { idempotencyKey: 'a1', requesterId: 'p1', handle: 'cara', privacy: 'full' });
  const mutual = await addFriendByHandle(deps, { idempotencyKey: 'c1', requesterId: 'p3', handle: 'alice', privacy: 'minimal' });
  assert.deepEqual([mutual.status, mutual.idempotencyKey, mutual.privacyAToB, mutual.privacyBToA], ['accepted', 'a1', 'full', 'minimal']);
  assert.deepEqual(await addFriendByHandle(deps, { idempotencyKey: 'c1', requesterId: 'p3', handle: 'alice', privacy: 'minimal' }), mutual);
  assert.deepEqual(await listFriends(deps, 'p3'), [{ friendId: 'p1', myPrivacy: 'minimal', theirPrivacy: 'full' }]);
});

test('postgres: concurrent requests for one pair settle on one row', { skip }, async (t) => {
  const { db, deps } = await setup(t);
  const results = await Promise.all([
    addFriendByHandle(deps, { idempotencyKey: 'x1', requesterId: 'p1', handle: 'bob' }),
    addFriendByHandle(deps, { idempotencyKey: 'x2', requesterId: 'p2', handle: 'alice' }),
  ]);
  assert.deepEqual(results.map((r) => r.playerA + r.playerB), ['p1p2', 'p1p2']);
  const { rows } = await db.query('SELECT status FROM friendships');
  assert.deepEqual(rows, [{ status: 'accepted' }], 'the second request in either order accepts the first');
});

test('postgres: one key racing for two pairs keeps one row and answers both with it', { skip }, async (t) => {
  const { db, deps } = await setup(t);
  const rec = (a, b) => ({ playerA: a, playerB: b, status: 'pending', requesterId: a, idempotencyKey: 'same', privacyAToB: 'summary', privacyBToA: 'summary', createdAt: '2026-12-21T15:00:00.000Z' });
  const [x, y] = await Promise.all([deps.store.upsertFriendship(rec('p1', 'p2')), deps.store.upsertFriendship(rec('p1', 'p3'))]);
  assert.deepEqual(x, y, 'the loser answers the winner\'s row rather than failing on UNIQUE (idempotency_key)');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM friendships')).rows[0].n, 1);
});
