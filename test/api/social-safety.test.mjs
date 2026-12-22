import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blockPlayer, unblockPlayer, mutePlayer, unmutePlayer, isMuted,
  reportPlayer, canSendFreeText, createMemorySafetyStore,
} from '../../services/api/src/modules/social/index.ts';

const mk = (connected = [['p1', 'p2']]) => {
  const edges = new Set(connected.flatMap(([a, b]) => [`${a}:${b}`, `${b}:${a}`]));
  const store = createMemorySafetyStore();
  let seq = 0;
  return {
    store,
    deps: {
      store,
      relationships: { async areConnected(a, b) { return edges.has(`${a}:${b}`); } },
      now: () => new Date('2026-12-21T15:00:00.000Z'),
      nextId: () => `rep_${++seq}`,
    },
  };
};

test('report reaches the moderation queue and retries are idempotent', async () => {
  const { deps, store } = mk();
  const input = { idempotencyKey: 'key-1', reporterId: 'p1', targetId: 'p2', reason: 'harassment', targetKind: 'player' };
  const first = await reportPlayer(deps, input);
  const retry = await reportPlayer(deps, input);
  assert.equal(first.status, 'queued');
  assert.equal(first.createdAt, '2026-12-21T15:00:00.000Z');
  assert.deepEqual(retry, first);
  assert.equal((await store.listQueuedReports()).length, 1);
});

test('no free text to strangers; block stops both directions and unblock restores', async () => {
  const { deps } = mk([['p1', 'p2']]);
  assert.deepEqual(await canSendFreeText(deps, 'p1', 'stranger'), { allowed: false, reason: 'stranger' });
  assert.deepEqual(await canSendFreeText(deps, 'p1', 'p2'), { allowed: true });
  await blockPlayer(deps, 'p1', 'p2');
  assert.deepEqual(await canSendFreeText(deps, 'p1', 'p2'), { allowed: false, reason: 'blocked' });
  assert.deepEqual(await canSendFreeText(deps, 'p2', 'p1'), { allowed: false, reason: 'blocked' });
  await unblockPlayer(deps, 'p1', 'p2');
  assert.deepEqual(await canSendFreeText(deps, 'p1', 'p2'), { allowed: true });
});

test('mute suppresses for the muter only without blocking free text', async () => {
  const { deps } = mk([['p1', 'p2']]);
  await mutePlayer(deps, 'p1', 'p2');
  assert.equal(await isMuted(deps, 'p1', 'p2'), true);
  assert.equal(await isMuted(deps, 'p2', 'p1'), false);
  assert.deepEqual(await canSendFreeText(deps, 'p2', 'p1'), { allowed: true });
  await unmutePlayer(deps, 'p1', 'p2');
  assert.equal(await isMuted(deps, 'p1', 'p2'), false);
});

test('self-targeting and invalid report inputs fail loudly', async () => {
  const { deps } = mk();
  await assert.rejects(() => blockPlayer(deps, 'p1', 'p1'), /cannot target self/);
  await assert.rejects(() => mutePlayer(deps, 'p1', 'p1'), /cannot target self/);
  await assert.rejects(() => reportPlayer(deps, { idempotencyKey: 'k', reporterId: 'p1', targetId: 'p1', reason: 'spam', targetKind: 'player' }), /cannot target self/);
  await assert.rejects(() => reportPlayer(deps, { idempotencyKey: ' ', reporterId: 'p1', targetId: 'p2', reason: 'spam', targetKind: 'player' }), /idempotencyKey/);
  await assert.rejects(() => reportPlayer(deps, { idempotencyKey: 'k2', reporterId: 'p1', targetId: 'p2', reason: 'unknown', targetKind: 'player' }), /unknown reason/);
});
