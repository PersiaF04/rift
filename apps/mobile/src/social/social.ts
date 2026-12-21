import type { ApiError, ApiResult, BoardEntry, BoardScope, Duel, Friend } from '../api/types.ts';

export const rankBoard = (entries: readonly BoardEntry[]): BoardEntry[] =>
  [...entries].sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));

// Household and friends weekly boards only (no global v1, E10.R2).
export const boardLines = (entries: readonly BoardEntry[], scope: BoardScope, resetsAt: string): string[] => [
  scope === 'household' ? 'Household weekly board' : 'Friends weekly board',
  ...rankBoard(entries).map((e, i) => `${i + 1}. ${e.name}${e.me ? ' (you)' : ''}, Rank ${e.rank}, ${e.xp} XP`),
  `Weekly reset: ${resetsAt.slice(0, 10)}`,
];

// Friendly weekly XP duels; the server decides the result (E10.R4).
export const duelLine = (d: Duel): string => d.status === 'pending'
  ? `Duel vs ${d.opponentName}: pending acceptance (ends ${d.endsAt.slice(0, 10)})`
  : d.status === 'active'
    ? `Duel vs ${d.opponentName}: ${d.myXp} vs ${d.opponentXp} XP, server decides ${d.endsAt.slice(0, 10)}`
    : `Duel vs ${d.opponentName}: ${d.status} (${d.myXp} vs ${d.opponentXp} XP)`;

export const challengeable = (friends: readonly Friend[], duels: readonly Duel[]): Friend[] =>
  friends.filter((f) => !duels.some((d) => d.opponentId === f.id && (d.status === 'pending' || d.status === 'active')));

export type ChallengeState = { kind: 'idle' } | { kind: 'picking'; selectedId: string } | { kind: 'sending'; opponentName: string }
  | { kind: 'sent'; duel: Duel } | { kind: 'failed'; opponentId: string; opponentName: string; error: ApiError };

export const afterChallenge = (r: ApiResult<Duel>, opponentId: string, opponentName: string): ChallengeState =>
  r.ok ? { kind: 'sent', duel: r.value } : { kind: 'failed', opponentId, opponentName, error: r.error };

export function challengeView(s: ChallengeState): { title?: string; note?: string; action?: string; busy?: boolean } {
  if (s.kind === 'idle') return {};
  if (s.kind === 'picking') return { title: 'Pick a friend to duel', note: 'Weekly XP duel. The server decides the winner on reset.', action: 'Send duel challenge' };
  if (s.kind === 'sending') return { title: `Challenging ${s.opponentName}`, action: 'Sending challenge', busy: true };
  if (s.kind === 'sent') return { title: `Challenge sent to ${s.duel.opponentName}`, note: 'Pending acceptance. XP counts once the duel starts.' };
  return s.error.kind === 'offline'
    ? { title: `Challenge to ${s.opponentName} not sent`, note: "You're offline. Try again when you are back.", action: 'Send challenge again' }
    : { title: `Challenge to ${s.opponentName} not sent`, note: 'Nothing was lost.', action: 'Try again' };
}
