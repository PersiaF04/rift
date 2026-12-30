import { randomUUID } from 'node:crypto';
import type { Isolation } from '../../db/ports.ts';
import { transitionDuel, type DuelEvent, type DuelStatus, type DuelTransition } from './duel-lifecycle.ts';

/** Named isolation level for the duel settlement read-then-write race (DDIA 8, E10.R4). */
export const DUEL_SETTLEMENT_ISOLATION: Isolation = 'SERIALIZABLE';

export type DuelOutcome = 'challenger' | 'opponent' | 'tie';
export type WeeklyDuel = {
  id: string; weekKey: string; challengerId: string; opponentId: string;
  endsAt: number; status: DuelStatus; idempotencyKey: string; createdAt: number;
  acceptedAt?: number; endedAt?: number; winnerId?: string;
};
export type DuelResult = {
  duelId: string; weekKey: string; challengerId: string; opponentId: string;
  challengerXp: number; opponentXp: number; winnerId: string | null;
  outcome: DuelOutcome; decidedAt: string; isolation: Isolation;
};
export type DuelOutboxEvent = { type: 'duel.decided'; payload: DuelResult };
export type CreateDuelInput = {
  weekKey: string; challengerId: string; opponentId: string; endsAt: number; idempotencyKey: string;
};
export type DuelDeps = { store: DuelStore; now: () => number; id?: () => string };

export interface DuelTx {
  lockDuel(duelId: string): Promise<WeeklyDuel | null>;
  getResult(duelId: string): Promise<DuelResult | null>;
  /** XP granted to the player in the ISO week `weekKey`, counting only grants at or after `since` (ms). */
  sumWeeklyXp(playerId: string, weekKey: string, since: number): Promise<number>;
  saveResult(result: DuelResult): Promise<void>;
  saveLifecycle(duel: WeeklyDuel): Promise<void>;
  enqueueOutbox(event: DuelOutboxEvent): Promise<void>;
}

export interface DuelStore {
  create(duel: WeeklyDuel): Promise<WeeklyDuel>;
  /** Ids of up to `limit` pending duels whose accept deadline is at or before `now`, oldest first; read without locks. */
  lapsedPending(now: number, limit: number): Promise<string[]>;
  tx<T>(isolation: Isolation, fn: (tx: DuelTx) => Promise<T>): Promise<T>;
}

/** Pure rule: decides a weekly XP duel winner from authoritative server-side totals. */
export function decideWinner(
  challengerId: string, opponentId: string, challengerXp: number, opponentXp: number,
): { winnerId: string | null; outcome: DuelOutcome } {
  const c = Math.max(0, challengerXp);
  const o = Math.max(0, opponentXp);
  if (c > o) return { winnerId: challengerId, outcome: 'challenger' };
  if (o > c) return { winnerId: opponentId, outcome: 'opponent' };
  return { winnerId: null, outcome: 'tie' };
}

export async function createWeeklyDuel(deps: DuelDeps, input: CreateDuelInput): Promise<WeeklyDuel> {
  if (!input.weekKey || !input.idempotencyKey || !input.challengerId || !input.opponentId) {
    throw new Error('weekKey, idempotencyKey, challengerId and opponentId are required');
  }
  if (input.challengerId === input.opponentId) throw new Error('cannot duel self');
  if (input.endsAt <= deps.now()) throw new Error('endsAt must be in the future');
  return deps.store.create({ ...input, id: (deps.id ?? randomUUID)(), status: 'pending', createdAt: deps.now() });
}

/** Settles an ended weekly duel server-side inside a SERIALIZABLE transaction. */
export function settleWeeklyDuel(
  deps: DuelDeps, duelId: string,
): Promise<{ result: DuelResult; decided: boolean }> {
  return deps.store.tx(DUEL_SETTLEMENT_ISOLATION, async (tx) => {
    const duel = await tx.lockDuel(duelId);
    if (!duel) throw new Error(`duel not found: ${duelId}`);
    if (duel.status === 'settled') {
      const existing = await tx.getResult(duelId);
      if (!existing) throw new Error(`missing result for settled duel: ${duelId}`);
      return { result: existing, decided: false };
    }
    if (duel.status !== 'active') throw new Error(`duel is ${duel.status}, not active`);
    if (deps.now() < duel.endsAt) throw new Error('duel has not ended');
    // §5: XP counts from max(accepted_at, period_start). An active row older than accepted_at scores the whole week.
    const since = duel.acceptedAt ?? 0;
    const challengerXp = await tx.sumWeeklyXp(duel.challengerId, duel.weekKey, since);
    const opponentXp = await tx.sumWeeklyXp(duel.opponentId, duel.weekKey, since);
    const { winnerId, outcome } = decideWinner(duel.challengerId, duel.opponentId, challengerXp, opponentXp);
    const result: DuelResult = {
      duelId: duel.id, weekKey: duel.weekKey, challengerId: duel.challengerId, opponentId: duel.opponentId,
      challengerXp, opponentXp, winnerId, outcome,
      decidedAt: new Date(deps.now()).toISOString(), isolation: DUEL_SETTLEMENT_ISOLATION,
    };
    await tx.saveResult(result);
    await tx.enqueueOutbox({ type: 'duel.decided', payload: result });
    return { result, decided: true };
  });
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export class DuelNotFoundError extends Error { constructor(duelId: string) { super(`duel not found: ${duelId}`); } }

/**
 * Named isolation for a lifecycle transition (DDIA 8): READ COMMITTED plus `SELECT ... FOR UPDATE` on the duel row.
 * The whole state is that one row, so the row lock serializes an accept racing the expiry sweep or a forfeit, and the
 * transition can join a keyed route's READ COMMITTED transaction (`inIdempotentTx` refuses SERIALIZABLE there).
 */
export const DUEL_TRANSITION_ISOLATION: Isolation = 'READ COMMITTED';

/** Applies one lifecycle event (accept, decline, cancel, expire, forfeit) under the duel's row lock; a refusal changes nothing. */
export function applyDuelEvent(deps: DuelDeps, duelId: string, event: DuelEvent): Promise<DuelTransition> {
  return deps.store.tx(DUEL_TRANSITION_ISOLATION, async (tx) => {
    const duel = await tx.lockDuel(duelId);
    if (!duel) throw new DuelNotFoundError(duelId);
    // A weekly duel's period is the ISO week that ends at `endsAt`.
    const res = transitionDuel({ ...duel, periodStart: duel.endsAt - WEEK_MS, periodEnd: duel.endsAt }, event, deps.now());
    if (res.ok) await tx.saveLifecycle({ ...duel, ...res.duel });
    return res;
  });
}

/** How many lapsed challenges one sweep expires; the rest wait for the next sweep. */
export const EXPIRY_SWEEP_LIMIT = 100;

/**
 * The §5 expiry sweep: each lapsed pending duel gets `expire` in its own transition under its row lock
 * (`applyDuelEvent`), so an accept or cancel that commits first wins and the sweep's refusal changes nothing.
 * Returns how many duels it expired.
 */
export async function expireLapsedDuels(deps: DuelDeps, limit = EXPIRY_SWEEP_LIMIT): Promise<number> {
  let expired = 0;
  for (const id of await deps.store.lapsedPending(deps.now(), limit)) {
    const res = await applyDuelEvent(deps, id, { type: 'expire' });
    if (res.ok) expired++;
  }
  return expired;
}
