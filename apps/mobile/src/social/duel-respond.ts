import type { ApiResult, Duel, DuelAction, DuelActionReceipt } from '../api/types.ts';

/**
 * The §5 moves the Friends screen offers on one duel row. Either side can forfeit an active duel. A pending duel this
 * player sent can be cancelled. The board's `Duel` doesn't say who sent a pending duel, so one this player didn't
 * send here offers nothing: accept and decline wait until the board carries the challenger (open on #517).
 */
export function duelMoves(duel: Duel, sentByMe: boolean): DuelAction[] {
  if (duel.status === 'active') return ['forfeit'];
  return duel.status === 'pending' && sentByMe ? ['cancel'] : [];
}

const BOARD_STATUS: Partial<Record<DuelActionReceipt['status'], Duel['status']>> = { active: 'active', forfeited: 'lost' };
const LEAVES: ReadonlySet<DuelActionReceipt['status']> = new Set(['declined', 'cancelled', 'expired']);

/** The board after the server's receipt: a declined, cancelled or expired duel leaves it (the pair is free again), a forfeit by me is a loss. */
export function afterMove(duels: readonly Duel[], receipt: DuelActionReceipt): Duel[] {
  if (LEAVES.has(receipt.status)) return duels.filter((d) => d.duelId !== receipt.duelId);
  const status = BOARD_STATUS[receipt.status];
  return duels.map((d) => (d.duelId === receipt.duelId && status ? { ...d, status } : d));
}

const DONE: Record<DuelAction, string> = {
  accept: 'Duel accepted. XP counts from now.', decline: 'Duel declined.', cancel: 'Challenge cancelled.', forfeit: 'Duel forfeited.',
};

/** What the screen says after a move, so a failed one is never silent. */
export function moveNote(r: ApiResult<DuelActionReceipt>, action: DuelAction, opponentName: string): string {
  if (r.ok) return `${DONE[action]} (${opponentName})`;
  if (r.error.kind === 'offline') return `You're offline. The duel with ${opponentName} didn't change. Try again when you are back.`;
  if (r.error.kind === 'invalid' || r.error.kind === 'not_found') return `The duel with ${opponentName} has already changed.`;
  return `The duel with ${opponentName} didn't change. Try again.`;
}
