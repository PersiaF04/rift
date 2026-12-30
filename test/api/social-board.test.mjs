import test from 'node:test';
import assert from 'node:assert/strict';
import { socialBoard, weekEndsAt } from '../../services/api/src/modules/social/index.ts';

const at = Date.parse('2026-12-02T15:30:00.000Z'); // a Wednesday
const me = { id: 'p-me', handle: 'persia', name: 'Persia', rank: 'E', weeklyXp: 120, clears: 3, lastAwardAt: at - 1000 };
const sam = { id: 'p-sam', handle: 'sam', name: 'Sam', rank: 'D', weeklyXp: 180, clears: 4, lastAwardAt: at, theirPrivacy: 'summary' };
const ali = { id: 'p-ali', handle: 'ali', name: 'Ali', rank: 'E', weeklyXp: 140, clears: 2, lastAwardAt: at, theirPrivacy: 'full' };
const kit = { id: 'p-kit', handle: 'kit', name: 'Kit', rank: 'C', weeklyXp: 999, clears: 9, lastAwardAt: at, theirPrivacy: 'minimal' };
const duel = (duelId, endsAt) => ({ duelId, opponentId: 'p-ali', opponentName: 'Ali', status: 'active', myXp: 120, opponentXp: 140, endsAt });

test('weekEndsAt is the next Monday 00:00Z, and a Monday belongs to the week it starts', () => {
  assert.equal(new Date(weekEndsAt(at)).toISOString(), '2026-12-07T00:00:00.000Z');
  assert.equal(new Date(weekEndsAt(Date.parse('2026-12-06T23:59:59.999Z'))).toISOString(), '2026-12-07T00:00:00.000Z');
  assert.equal(new Date(weekEndsAt(Date.parse('2026-12-07T00:00:00.000Z'))).toISOString(), '2026-12-14T00:00:00.000Z');
});

test('socialBoard builds the app\'s SocialBoard: @handles, ranked boards, the viewer marked me', () => {
  const board = socialBoard({ me, friends: [ali, sam], housemates: [sam, me], duels: [], now: at });
  assert.deepEqual(board, {
    inviteHandle: '@persia',
    friends: [
      { id: 'p-ali', handle: '@ali', name: 'Ali', rank: 'E', weeklyXp: 140 },
      { id: 'p-sam', handle: '@sam', name: 'Sam', rank: 'D', weeklyXp: 180 },
    ],
    householdBoard: [{ id: 'p-sam', name: 'Sam', rank: 'D', xp: 180 }, { id: 'p-me', name: 'Persia', rank: 'E', xp: 120, me: true }],
    friendsBoard: [
      { id: 'p-sam', name: 'Sam', rank: 'D', xp: 180 },
      { id: 'p-ali', name: 'Ali', rank: 'E', xp: 140 },
      { id: 'p-me', name: 'Persia', rank: 'E', xp: 120, me: true },
    ],
    duels: [],
    resetsAt: '2026-12-07T00:00:00.000Z',
  });
});

test('a friend who hides XP shows rank and 0 XP and stays off the friends board, but not off the household board', () => {
  const board = socialBoard({ me, friends: [kit], housemates: [{ ...kit, theirPrivacy: undefined }], duels: [], now: at });
  assert.deepEqual(board.friends, [{ id: 'p-kit', handle: '@kit', name: 'Kit', rank: 'C', weeklyXp: 0 }]);
  assert.deepEqual(board.friendsBoard.map((e) => e.id), ['p-me']);
  assert.deepEqual(board.householdBoard.map((e) => [e.id, e.xp]), [['p-kit', 999], ['p-me', 120]]);
});

test('no friends and no household: the household board is empty, the friends board holds just the viewer', () => {
  const lonely = socialBoard({ me, friends: [{ ...me, theirPrivacy: 'full' }], housemates: null, duels: [], now: at });
  assert.deepEqual(lonely.friends, []);
  assert.deepEqual(lonely.householdBoard, []);
  assert.deepEqual(lonely.friendsBoard, [{ id: 'p-me', name: 'Persia', rank: 'E', xp: 120, me: true }]);
  const alone = socialBoard({ me, friends: [], housemates: [], duels: [], now: at });
  assert.deepEqual(alone.householdBoard, lonely.friendsBoard, 'alone in a household: the board still holds the viewer');
});

test('XP ties break by more verified clears, then the earlier last award, then player id, never by name', () => {
  const p = (id, name, clears, lastAwardAt) => ({ id, handle: id, name, rank: 'E', weeklyXp: 50, clears, lastAwardAt, theirPrivacy: 'full' });
  const friends = [p('p-a', 'Ann', 1, at), p('p-b', 'Abe', 2, at), p('p-c', 'Al', 1, at - 5), p('p-e', 'Aa', 1, at - 5), p('p-z', 'A', 0, null)];
  const board = socialBoard({ me: { ...me, weeklyXp: 10 }, friends, housemates: null, duels: [], now: at });
  assert.deepEqual(board.friendsBoard.map((e) => e.id), ['p-b', 'p-c', 'p-e', 'p-a', 'p-z', 'p-me']);
});

test('duels order by their end instant, whatever the timestamp precision', () => {
  const duels = [duel('d-late', '2026-12-07T00:00:00.500Z'), duel('d-early', '2026-12-07T00:00:00Z'), duel('d-2', '2026-12-14T00:00:00Z')];
  assert.deepEqual(socialBoard({ me, friends: [], housemates: null, duels, now: at }).duels.map((d) => d.duelId), ['d-early', 'd-late', 'd-2']);
});
