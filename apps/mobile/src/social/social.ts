import type { ApiError, ApiResult, Duel, Friend, LeaderboardEntry } from '../api/types.ts';

export type RankedEntry = LeaderboardEntry & { rank: number };

// Display ordering of server-supplied weekly XP; never awards XP or decides duels client-side.
export function rankEntries(entries: readonly LeaderboardEntry[]): RankedEntry[] {
  return [...entries]
    .sort((a, b) => b.weeklyXp - a.weeklyXp || a.name.localeCompare(b.name))
    .map((entry, i) => ({ ...entry, rank: i + 1 }));
}

export const eligibleOpponents = (friends: readonly Friend[], duels: readonly Duel[]): Friend[] => {
  const busy = new Set(duels.filter((d) => d.status === 'pending' || d.status === 'active').map((d) => d.opponentId));
  return friends.filter((f) => !f.muted && !busy.has(f.id));
};

// Duel status is decided server-side (E10.R4); copy reflects `d.status` directly.
export function duelLine(d: Duel): string {
  const end = d.endsAt.slice(0, 10);
  switch (d.status) {
    case 'pending': return `Pending duel with ${d.opponentName} · ends ${end}`;
    case 'active': return `Active duel with ${d.opponentName}: ${d.myXp} vs ${d.opponentXp} XP · ends ${end}`;
    case 'won': return `Won vs ${d.opponentName} (${d.myXp}–${d.opponentXp} XP)`;
    case 'lost': return `Lost vs ${d.opponentName} (${d.myXp}–${d.opponentXp} XP)`;
    case 'tied': return `Tied vs ${d.opponentName} (${d.myXp}–${d.opponentXp} XP)`;
  }
}

export type Challenge =
  | { kind: 'idle' }
  | { kind: 'sending'; opponentName: string }
  | { kind: 'sent'; duel: Duel }
  | { kind: 'failed'; error: ApiError };

export const afterChallenge = (r: ApiResult<Duel>): Challenge =>
  r.ok ? { kind: 'sent', duel: r.value } : { kind: 'failed', error: r.error };

export type ChallengeView = { note?: string; action: string; busy?: boolean };

export function challengeView(c: Challenge, targetName?: string): ChallengeView {
  switch (c.kind) {
    case 'idle': return { action: 'Challenge to a duel', note: targetName ? `Weekly XP duel with ${targetName}. The server decides the result.` : 'All friends already have a duel this week.' };
    case 'sending': return { action: 'Sending challenge', note: `Challenging ${c.opponentName}.`, busy: true };
    case 'sent': return { action: 'Challenge to a duel', note: `Challenge sent to ${c.duel.opponentName}. Ends ${c.duel.endsAt.slice(0, 10)}.` };
    case 'failed': return c.error.kind === 'offline'
      ? { action: 'Try challenge again', note: "You're offline. The challenge didn't send." }
      : { action: 'Try challenge again', note: "The challenge didn't send. Nothing was lost." };
  }
}
