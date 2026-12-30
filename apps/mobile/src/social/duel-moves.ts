import type { Duel, DuelAction, DuelActionReceipt } from '../api/types.ts';

export type DuelMoveRefusal = 'wrong_party' | 'not_pending' | 'not_active';
export type DuelMove =
  | { ok: true; receipt: DuelActionReceipt; duels: Duel[] }
  | { ok: false; reason: DuelMoveRefusal };

const ENDS: Record<'decline' | 'cancel', DuelActionReceipt['status']> = { decline: 'declined', cancel: 'cancelled' };

/**
 * Replay's stand-in for the server's social-rules §5 moves on the board's duels, so the offline app answers
 * `respondDuel` the way `POST /v1/duels/:id/:action` does: the opponent accepts or declines a pending duel, the
 * challenger cancels it, either side forfeits an active one, and an ended duel takes no move. A declined or
 * cancelled duel leaves the board (it frees the pair); a forfeit by me is a loss. Replay has no clock, so the
 * 24-hour accept window and the period end are the server's alone.
 */
export function moveDuel(duels: readonly Duel[], duel: Duel, action: DuelAction, iChallenged: boolean): DuelMove {
  const refuse = (reason: DuelMoveRefusal): DuelMove => ({ ok: false, reason });
  const others = duels.filter((d) => d.duelId !== duel.duelId);
  const receipt = (status: DuelActionReceipt['status']) => ({ duelId: duel.duelId, status });
  if (duel.status === 'active') {
    if (action !== 'forfeit') return refuse('not_pending');
    return { ok: true, receipt: receipt('forfeited'), duels: duels.map((d) => (d === duel ? { ...d, status: 'lost' as const } : d)) };
  }
  if (duel.status !== 'pending') return refuse(action === 'forfeit' ? 'not_active' : 'not_pending');
  if (action === 'forfeit') return refuse('not_active');
  if ((action === 'cancel') !== iChallenged) return refuse('wrong_party');
  if (action === 'accept') return { ok: true, receipt: receipt('active'), duels: duels.map((d) => (d === duel ? { ...d, status: 'active' as const } : d)) };
  return { ok: true, receipt: receipt(ENDS[action]), duels: others };
}
