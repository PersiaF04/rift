// Pure household rules: invite validity, fairness measure and confirmation sampling. No I/O, no clock.
export type InviteState = { expiresAt: number; revokedAt: number | null; uses: number; maxUses: number };
export type InviteStatus = 'ok' | 'expired' | 'revoked' | 'used_up';

/** Defaults are config, not law: callers pass their own ttl, max uses and rate. */
export const DEFAULT_INVITE_TTL_MS = 7 * 24 * 3600 * 1000;
export const DEFAULT_INVITE_MAX_USES = 1;
export const DEFAULT_SPOT_CHECK_RATE = 0.2;

export function inviteStatus(i: InviteState, now: number): InviteStatus {
  if (i.revokedAt !== null) return 'revoked';
  if (now >= i.expiresAt) return 'expired';
  return i.uses >= i.maxUses ? 'used_up' : 'ok';
}

/** (max - min) / mean of cumulative effort. 0 for no members or a zero mean (nothing assigned yet). */
export function imbalance(loads: readonly number[]): number {
  if (loads.length === 0) return 0;
  const mean = loads.reduce((s, x) => s + x, 0) / loads.length;
  return mean === 0 ? 0 : (Math.max(...loads) - Math.min(...loads)) / mean;
}

/** Whole weeks since the Unix epoch for a YYYY-MM-DD week start; feeds planWeek's rotating tie-break. */
export function weekIndexOf(weekStart: string): number {
  const [rawY, rawM, d] = weekStart.split('-').map(Number);
  const y = rawM <= 2 ? rawY - 1 : rawY;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (rawM + (rawM > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return Math.floor((era * 146097 + doe - 719468) / 7);
}

/** FNV-1a, 32 bit, mapped to [0, 1). Deterministic, so a replayed proof gets the same sampling answer. */
export function unitHash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h / 2 ** 32;
}

export function spotCheckSelected(proofId: string, salt: string, rate: number = DEFAULT_SPOT_CHECK_RATE): boolean {
  return unitHash(`${salt}:${proofId}`) < rate;
}

/** A housemate other than the doer, chosen with the injected `rand` (a value in [0, 1)). null when nobody else is eligible. */
export function pickConfirmer(members: readonly string[], doerId: string, rand: () => number): string | null {
  const eligible = members.filter((m) => m !== doerId).sort();
  return eligible.length === 0 ? null : eligible[Math.floor(rand() * eligible.length) % eligible.length];
}
