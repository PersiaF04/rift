import type { Rank } from '@rift/rules';
import { canSeeField } from './friends.ts';
import type { PrivacyLevel } from './friends.ts';

// Wire types of the app's `SocialBoard` (apps/mobile/src/api/types.ts), mirrored as privacy/summary.ts does.
export type AppFriend = { id: string; handle: string; name: string; rank: Rank; weeklyXp: number };
export type AppBoardEntry = { id: string; name: string; rank: Rank; xp: number; me?: boolean };
export type AppDuel = { duelId: string; opponentId: string; opponentName: string; status: 'pending' | 'active' | 'won' | 'lost' | 'draw'; myXp: number; opponentXp: number; endsAt: string };
export type SocialBoard = { inviteHandle: string; friends: AppFriend[]; householdBoard: AppBoardEntry[]; friendsBoard: AppBoardEntry[]; duels: AppDuel[]; resetsAt: string };

/** One player as the board reads them: `handle` without the `@`, XP earned this ISO week. */
export type BoardPlayer = { id: string; handle: string; name: string; rank: Rank; weeklyXp: number };
/** An accepted friend and the privacy level they chose toward the viewer. */
export type BoardFriend = BoardPlayer & { theirPrivacy: PrivacyLevel };
export type SocialInput = { me: BoardPlayer; friends: readonly BoardFriend[]; housemates: readonly BoardPlayer[]; duels: readonly AppDuel[]; now: number };

const DAY = 86_400_000;

/** Monday 00:00Z after `at`: where the ISO week holding `at` ends and the weekly boards reset. */
export function weekEndsAt(at: number): number {
  const midnight = Math.floor(at / DAY) * DAY;
  const isoDay = new Date(midnight).getUTCDay() || 7; // Monday 1 .. Sunday 7
  return midnight + (8 - isoDay) * DAY;
}

/** `@handle`, or empty for a player who has not set one up yet (no one can find them by handle). */
const at = (handle: string) => (handle ? `@${handle}` : '');
const entry = (p: BoardPlayer, me = false): AppBoardEntry => ({ id: p.id, name: p.name, rank: p.rank, xp: p.weeklyXp, ...(me ? { me: true } : {}) });
/** Most XP first; a tie goes by name, then id, so the order never depends on the store's. */
const ranked = (entries: AppBoardEntry[]): AppBoardEntry[] =>
  entries.sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

/**
 * Pure. The viewer's `SocialBoard` for `GET /v1/social`. A friend shows their rank always and their weekly XP only when
 * their privacy lets the viewer see XP (`canSeeField`); a friend who hides XP reads 0 and stays off the friends board,
 * since a board of hidden numbers would rank them anyway. Housemates share one household board with everyone's XP
 * (E10.R2). The viewer is on both boards, never in their own friend list or twice on a board.
 */
export function socialBoard(input: SocialInput): SocialBoard {
  const { me } = input;
  const others = input.friends.filter((f) => f.id !== me.id);
  const visible = others.filter((f) => canSeeField(f.theirPrivacy, 'xp'));
  return {
    inviteHandle: at(me.handle),
    friends: others.map((f) => ({ id: f.id, handle: at(f.handle), name: f.name, rank: f.rank, weeklyXp: canSeeField(f.theirPrivacy, 'xp') ? f.weeklyXp : 0 })),
    householdBoard: ranked([entry(me, true), ...input.housemates.filter((h) => h.id !== me.id).map((h) => entry(h))]),
    friendsBoard: ranked([entry(me, true), ...visible.map((f) => entry(f))]),
    duels: [...input.duels].sort((a, b) => a.endsAt.localeCompare(b.endsAt) || a.duelId.localeCompare(b.duelId)),
    resetsAt: new Date(weekEndsAt(input.now)).toISOString(),
  };
}
