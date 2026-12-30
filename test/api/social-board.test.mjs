import test from 'node:test';
import assert from 'node:assert/strict';
import { socialBoard, weekEndsAt } from '../../services/api/src/modules/social/index.ts';

const at = Date.parse('2026-12-02T15:30:00.000Z'); // a Wednesday
const me = { id: 'p-me', handle: 'persia', name: 'Persia', rank: 'E', weeklyXp: 120 };
const sam = { id: 'p-sam', handle: 'sam', name: 'Sam', rank: 'D', weeklyXp: 180, theirPrivacy: 'summary' };
const ali = { id: 'p-ali', handle: 'ali', name: 'Ali', rank: 'E', weeklyXp: 140, theirPrivacy: 'full' };
const kit = { id: 'p-kit', handle: 'kit', name: 'Kit', rank: 'C', weeklyXp: 999, theirPrivacy: 'minimal' };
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

test('no friends and no household: both boards hold just the viewer; ties go by name then id; duels by end', () => {
  const lonely = socialBoard({ me, friends: [{ ...me, theirPrivacy: 'full' }], housemates: [], duels: [], now: at });
  assert.deepEqual(lonely.friends, []);
  assert.deepEqual(lonely.householdBoard, [{ id: 'p-me', name: 'Persia', rank: 'E', xp: 120, me: true }]);
  assert.deepEqual(lonely.friendsBoard, lonely.householdBoard);
  const tied = [{ ...sam, id: 'p-z', name: 'Bo', weeklyXp: 120 }, { ...sam, id: 'p-a', name: 'Bo', weeklyXp: 120 }];
  const board = socialBoard({ me, friends: tied, housemates: [], duels: [duel('d-2', '2026-12-14T00:00:00Z'), duel('d-1', '2026-12-07T00:00:00Z')], now: at });
  assert.deepEqual(board.friendsBoard.map((e) => e.id), ['p-a', 'p-z', 'p-me']);
  assert.deepEqual(board.duels.map((d) => d.duelId), ['d-1', 'd-2']);
});
