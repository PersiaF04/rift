/**
 * The duel lifecycle from `docs/prd/social-rules.md` §5, as pure transitions with no I/O. A duel starts `pending`;
 * only the opponent's acceptance before expiry makes it `active`, and scoring starts at
 * `max(acceptedAt, periodStart)`. The store applies a transition under the duel row's `FOR UPDATE` lock.
 */
export type DuelStatus = 'pending' | 'active' | 'declined' | 'cancelled' | 'expired' | 'settled' | 'forfeited';

export type DuelLifecycle = {
  status: DuelStatus; challengerId: string; opponentId: string;
  createdAt: number; periodStart: number; periodEnd: number;
  acceptedAt?: number; endedAt?: number; winnerId?: string;
};

/** `block` and `deleteAccount` are the auto-forfeits: a participant blocks the opponent or deletes their account. */
export type DuelEvent =
  | { type: 'accept' | 'decline' | 'cancel' | 'forfeit' | 'block' | 'deleteAccount'; by: string }
  | { type: 'expire' };

export type DuelRefusal = 'not_participant' | 'wrong_party' | 'not_pending' | 'not_active' | 'expired' | 'not_expired';
export type DuelTransition = { ok: true; duel: DuelLifecycle } | { ok: false; reason: DuelRefusal };

/** A pending duel lapses 24 h after it was created, or at the period's end if that is earlier. */
export const DUEL_ACCEPT_WINDOW_MS = 24 * 60 * 60 * 1000;

export function acceptDeadline(duel: DuelLifecycle): number {
  return Math.min(duel.createdAt + DUEL_ACCEPT_WINDOW_MS, duel.periodEnd);
}

/** The half-open window `[start, end)` whose eligible XP an active duel scores, or null before acceptance. */
export function scoringWindow(duel: DuelLifecycle): { start: number; end: number } | null {
  if (duel.acceptedAt === undefined) return null;
  return { start: Math.max(duel.acceptedAt, duel.periodStart), end: duel.periodEnd };
}

const isForfeit = (event: DuelEvent): boolean =>
  event.type === 'forfeit' || event.type === 'block' || event.type === 'deleteAccount';
const refuse = (reason: DuelRefusal): DuelTransition => ({ ok: false, reason });
const end = (duel: DuelLifecycle, status: DuelStatus, now: number, winnerId?: string): DuelTransition =>
  ({ ok: true, duel: { ...duel, status, endedAt: now, ...(winnerId === undefined ? {} : { winnerId }) } });

function onPending(duel: DuelLifecycle, event: DuelEvent, now: number): DuelTransition {
  const lapsed = now >= acceptDeadline(duel);
  if (event.type === 'expire') return lapsed ? end(duel, 'expired', now) : refuse('not_expired');
  if (isForfeit(event)) return refuse('not_active');
  if (lapsed) return refuse('expired');
  if (event.type === 'cancel') return event.by === duel.challengerId ? end(duel, 'cancelled', now) : refuse('wrong_party');
  if (event.by !== duel.opponentId) return refuse('wrong_party');
  if (event.type === 'decline') return end(duel, 'declined', now);
  return { ok: true, duel: { ...duel, status: 'active', acceptedAt: now } };
}

function onActive(duel: DuelLifecycle, event: DuelEvent, now: number): DuelTransition {
  // From `periodEnd` the duel is due for settlement: a late forfeit can't overturn the score.
  if (now >= duel.periodEnd) return refuse('not_active');
  if (isForfeit(event) && event.type !== 'expire') {
    const winnerId = event.by === duel.challengerId ? duel.opponentId : duel.challengerId;
    return end(duel, 'forfeited', now, winnerId);
  }
  return refuse('not_pending');
}

/** Applies one event at `now`. Terminal duels never change; settlement stays in `settleWeeklyDuel`. */
export function transitionDuel(duel: DuelLifecycle, event: DuelEvent, now: number): DuelTransition {
  if (event.type !== 'expire' && event.by !== duel.challengerId && event.by !== duel.opponentId) {
    return refuse('not_participant');
  }
  if (duel.status === 'pending') return onPending(duel, event, now);
  if (duel.status === 'active') return onActive(duel, event, now);
  return refuse(isForfeit(event) ? 'not_active' : 'not_pending');
}
