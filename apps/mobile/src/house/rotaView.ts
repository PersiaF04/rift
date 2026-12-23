import type { Household } from '../api/types.ts';
import { claimConflict, days, openOffers, rotaWeek, swapPeers } from './rota.ts';

/** Everything RotaWeekScreen derives from the household: the week, swap partners, incoming offers and the claim-conflict note. */
export function rotaView(house: Household | null, peerId?: string) {
  if (!house) return { week: [], peers: [], peer: undefined, incoming: [], conflictNote: undefined };
  const week = rotaWeek(house.members, house.chores, house.claims);
  const peers = swapPeers(house.members, house.me), conflict = claimConflict(week, house.me);
  return {
    week, peers, peer: peers.find((m) => m.id === peerId) ?? peers[0],
    incoming: openOffers(house.swaps ?? [], week, house.me),
    conflictNote: conflict ? `${conflict.first.name} claimed it first: ${days[conflict.day]}, ${conflict.chore}. Pick another day.` : undefined,
  };
}
