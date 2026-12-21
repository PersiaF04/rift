import type { ApiResult, Claim, ClaimResult, Household, Member } from '../api/types.ts';

export const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export type Slot = { day: number; chore: string; member: Member; claims: Claim[] };

// A 7-day preview turning through members and chores; the server's effort-fair rota (E6.R2) decides.
export function rotaWeek(members: readonly Member[], chores: readonly string[], claims: readonly Claim[] = []): Slot[] {
  if (!members.length || !chores.length) return [];
  return days.map((_, day) => ({ day, chore: chores[day % chores.length], member: members[day % members.length],
    claims: claims.filter((c) => c.day === day) }));
}

const before = (a: Claim, b: Claim) => a.at < b.at || (a.at === b.at && a.memberId < b.memberId);

export function firstClaim(claims: readonly Claim[]): Claim | undefined {
  return claims.length ? claims.reduce((a, b) => (before(b, a) ? b : a)) : undefined;
}

// The first slot where `memberId` claimed too but someone else got there first.
export function claimConflict(slots: readonly Slot[], memberId: string): { day: number; chore: string; first: Claim } | undefined {
  for (const slot of slots) {
    if (!slot.claims.some((c) => c.memberId === memberId)) continue;
    const first = firstClaim(slot.claims)!;
    if (first.memberId !== memberId) return { day: slot.day, chore: slot.chore, first };
  }
  return undefined;
}

export const swapTarget = (members: readonly Member[], me: string): Member | undefined => members.find((m) => m.id !== me);

export function claimFeedback(result: ApiResult<ClaimResult>, day: number, chore: string): string {
  if (!result.ok) return "That didn't save. Try again.";
  if (result.value.status === 'conflict') return `${result.value.first.name} claimed it first: ${days[day]}, ${chore}. Pick another day.`;
  return `Claimed ${days[day]}: ${chore}.`;
}

export function swapFeedback(result: ApiResult<Household>, day: number, chore: string, withName: string): string {
  return result.ok ? `Swapped ${days[day]} (${chore}) with ${withName}.` : "That didn't save. Try again.";
}
