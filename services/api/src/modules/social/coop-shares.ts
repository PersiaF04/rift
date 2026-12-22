import type { Isolation } from '../../db/ports.ts';

/** Isolation level for contribute/settle races (DDIA 8). */
export const COOP_ISOLATION: Isolation = 'SERIALIZABLE';

export type CoopRift = {
  id: string;
  householdId: string;
  title: string;
  totalXp: number;
  status: 'open' | 'settled';
  createdAt: string;
  settledAt: string | null;
};

export type CoopContribution = {
  riftId: string;
  idempotencyKey: string;
  playerId: string;
  units: number;
  at: string;
};

export type CoopShare = { playerId: string; units: number; sharePercent: number; xp: number };
export type CoopSettlement = { riftId: string; status: 'settled'; settledAt: string; shares: CoopShare[] };

export function assertPosInt(n: number, name: string): void {
  if (!Number.isSafeInteger(n) || n <= 0) throw new RangeError(`${name} must be a positive integer`);
}

function allocate(total: number, entries: readonly { playerId: string; units: number }[]): Map<string, number> {
  const sum = entries.reduce((a, e) => a + e.units, 0);
  const parts = entries.map((e) => ({
    ...e,
    floor: Math.floor((e.units * total) / sum),
    rem: (e.units * total) % sum,
  }));
  let leftover = total - parts.reduce((a, p) => a + p.floor, 0);
  parts.sort((a, b) => b.rem - a.rem || b.units - a.units || a.playerId.localeCompare(b.playerId));
  const out = new Map<string, number>();
  for (const p of parts) {
    out.set(p.playerId, p.floor + (leftover > 0 ? 1 : 0));
    if (leftover > 0) leftover--;
  }
  return out;
}

/** Pure largest-remainder allocation: sharePercent sums to 100 and xp sums to totalXp. */
export function computeShares(
  contributions: readonly Pick<CoopContribution, 'playerId' | 'units'>[],
  totalXp: number,
): CoopShare[] {
  assertPosInt(totalXp, 'totalXp');
  const totals = new Map<string, number>();
  for (const c of contributions) {
    assertPosInt(c.units, 'units');
    totals.set(c.playerId, (totals.get(c.playerId) ?? 0) + c.units);
  }
  const entries = [...totals.entries()]
    .map(([playerId, units]) => ({ playerId, units }))
    .sort((a, b) => b.units - a.units || a.playerId.localeCompare(b.playerId));
  if (entries.length === 0) return [];
  const pct = allocate(100, entries);
  const xp = allocate(totalXp, entries);
  return entries.map((e) => ({
    playerId: e.playerId,
    units: e.units,
    sharePercent: pct.get(e.playerId)!,
    xp: xp.get(e.playerId)!,
  }));
}
