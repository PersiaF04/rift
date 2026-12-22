import type { AiCostClass } from './policy.ts';

export type ReservationState = 'held' | 'settled' | 'released';

export interface Reservation {
  reservationId: string;
  playerId: string;
  month: string; // YYYY-MM (UTC)
  cls: AiCostClass;
  estCents: number; // worst-case cap: input + output + retries + vendor charges
  actualCents: number | null;
  overageCents: number;
  state: ReservationState;
}

export interface ReserveInput {
  reservationId: string;
  playerId: string;
  month: string;
  cls: AiCostClass;
  estCents: number;
  ceilingCents: number;
}

export type ReserveResult =
  | { ok: true; reservationId: string; duplicate?: true }
  | { ok: false; reason: 'over_ceiling' };

export interface BudgetSnapshot {
  heldCents: number;
  settledCents: number;
}

/** Port. Postgres implementation runs a guarded single-row UPDATE under READ COMMITTED. */
export interface BudgetStore {
  reserve(input: ReserveInput): Promise<ReserveResult>;
  settle(reservationId: string, actualCents: number): Promise<Reservation | undefined>;
  release(reservationId: string): Promise<Reservation | undefined>;
  getReservation(reservationId: string): Promise<Reservation | undefined>;
  getBudget(playerId: string, month: string): Promise<BudgetSnapshot>;
  listHeld(): Promise<Reservation[]>;
}

// TUNABLE placeholder (unmeasured default; override via AI_MONTHLY_CEILING_CENTS).
export const DEFAULT_MONTHLY_CEILING_CENTS = 200;

export function monthKey(now: Date): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function createMemoryBudgetStore(): BudgetStore {
  const budgets = new Map<string, BudgetSnapshot>();
  const rows = new Map<string, Reservation>();
  const bKey = (p: string, m: string) => `${p}:${m}`;
  const getOrInit = (p: string, m: string) => {
    const k = bKey(p, m);
    let b = budgets.get(k);
    if (!b) { b = { heldCents: 0, settledCents: 0 }; budgets.set(k, b); }
    return b;
  };
  return {
    async reserve(input) {
      const existing = rows.get(input.reservationId);
      if (existing) return { ok: true, reservationId: existing.reservationId, duplicate: true };
      const b = getOrInit(input.playerId, input.month);
      if (b.heldCents + b.settledCents + input.estCents > input.ceilingCents) return { ok: false, reason: 'over_ceiling' };
      b.heldCents += input.estCents;
      rows.set(input.reservationId, {
        reservationId: input.reservationId, playerId: input.playerId, month: input.month,
        cls: input.cls, estCents: input.estCents, actualCents: null, overageCents: 0, state: 'held',
      });
      return { ok: true, reservationId: input.reservationId };
    },
    async settle(reservationId, actualCents) {
      const r = rows.get(reservationId);
      if (!r || r.state !== 'held') return r ? { ...r } : undefined;
      const b = getOrInit(r.playerId, r.month);
      b.heldCents = Math.max(0, b.heldCents - r.estCents);
      b.settledCents += actualCents;
      r.actualCents = actualCents;
      r.overageCents = Math.max(0, actualCents - r.estCents);
      r.state = 'settled';
      return { ...r };
    },
    async release(reservationId) {
      const r = rows.get(reservationId);
      if (!r || r.state !== 'held') return r ? { ...r } : undefined;
      const b = getOrInit(r.playerId, r.month);
      b.heldCents = Math.max(0, b.heldCents - r.estCents);
      r.state = 'released';
      return { ...r };
    },
    async getReservation(id) { const r = rows.get(id); return r ? { ...r } : undefined; },
    async getBudget(p, m) { return { ...(budgets.get(bKey(p, m)) ?? { heldCents: 0, settledCents: 0 }) }; },
    async listHeld() { return [...rows.values()].filter((r) => r.state === 'held').map((r) => ({ ...r })); },
  };
}

/** Releases ONLY holds whose outcome is known unspent; live or ambiguous calls stay held as spent. */
export async function reconcile(store: BudgetStore, knownUnspentIds: ReadonlySet<string>): Promise<string[]> {
  const released: string[] = [];
  for (const r of await store.listHeld()) {
    if (!knownUnspentIds.has(r.reservationId)) continue;
    await store.release(r.reservationId);
    released.push(r.reservationId);
  }
  return released;
}
