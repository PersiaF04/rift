import type { ApiResult, Claim, ClaimResult, Household, Member, SwapRequest } from '../api/types.ts';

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

export const slotOwner = (slot: Slot): string => firstClaim(slot.claims)?.memberId ?? slot.member.id;
export const swapPeers = (members: readonly Member[], me: string): Member[] => members.filter((m) => m.id !== me);

// Claim stays open until `me` holds a recorded claim; Swap needs ownership (claimed or assigned) and a peer.
export function slotActions(slot: Slot, me: string, hasPeer: boolean): ('claim' | 'swap')[] {
  const claimed = firstClaim(slot.claims)?.memberId === me;
  return [...(claimed ? [] : ['claim' as const]), ...(hasPeer && slotOwner(slot) === me ? ['swap' as const] : [])];
}

// Pending offers to `me` that can still be accepted: the sender must still own the slot.
export const openOffers = (swaps: readonly SwapRequest[], week: readonly Slot[], me: string): SwapRequest[] =>
  swaps.filter((s) => s.status === 'pending' && s.toMemberId === me && week[s.day] !== undefined && slotOwner(week[s.day]!) === s.fromMemberId);

const errMsg = "That didn't save. Try again.";
export const claimFeedback = (r: ApiResult<ClaimResult>, day: number, chore: string): string => !r.ok ? errMsg
  : r.value.status === 'conflict' ? `${r.value.first.name} claimed it first: ${days[day]}, ${chore}. Pick another day.` : `Claimed ${days[day]}: ${chore}.`;
export const swapRequestFeedback = (r: ApiResult<Household>, day: number, chore: string, withName: string): string =>
  r.ok ? `Swap requested for ${days[day]} (${chore}) with ${withName}. Waiting for acceptance.` : errMsg;
export const swapResponseFeedback = (r: ApiResult<Household>, day: number, chore: string, fromName: string, accept: boolean): string =>
  r.ok ? `${accept ? 'Accepted' : 'Declined'} ${fromName}'s swap for ${days[day]} (${chore}).` : errMsg;
