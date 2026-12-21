import { randomBytes } from 'node:crypto';
import type { ProofNonce } from './types.ts';

export type NonceRecord = { playerId: string; riftId: string; expiresAt: number; usedAt: number | null };

export type CappedInsert = { ok: true } | { ok: false; oldestExpiresAt: number };

/** Port. A SQL store consumes with `UPDATE nonces SET used_at = $now WHERE ... AND used_at IS NULL AND expires_at > $now`. */
export interface NonceStore {
  /**
   * Inserts unless the player already holds `cap` active (unused, unexpired) nonces. Atomic per player:
   * SQL takes a per-player advisory lock, counts, then inserts in one READ COMMITTED tx (see proof_nonces.sql).
   */
  insert(value: string, rec: NonceRecord, cap: number, now: number): Promise<CappedInsert>;
  /** Deletes every nonce with `expires_at <= now` (used or not); returns how many. Uses `nonces_expires_at_idx`. */
  prune(now: number): Promise<number>;
  /** Atomically marks the nonce used; true only for the first valid caller. */
  consume(value: string, playerId: string, riftId: string, now: number): Promise<boolean>;
}

export function createMemoryNonceStore(): NonceStore {
  const rows = new Map<string, NonceRecord>();
  return {
    async insert(value, rec, cap, now) {
      if (rows.has(value)) throw new Error('unique violation: nonce');
      const active = [...rows.values()].filter((r) => r.playerId === rec.playerId && r.usedAt === null && r.expiresAt > now);
      if (active.length >= cap) return { ok: false, oldestExpiresAt: active.reduce((m, r) => Math.min(m, r.expiresAt), Infinity) };
      rows.set(value, { ...rec });
      return { ok: true };
    },
    async prune(now) {
      let n = 0;
      for (const [k, r] of rows) if (r.expiresAt <= now && rows.delete(k)) n++;
      return n;
    },
    async consume(value, playerId, riftId, now) {
      const r = rows.get(value);
      if (!r || r.usedAt !== null || r.expiresAt <= now || r.playerId !== playerId || r.riftId !== riftId) return false;
      r.usedAt = now;
      return true;
    },
  };
}

export type NonceDeps = { store: NonceStore; now: () => number; ttlMs?: number; maxActive?: number; random?: () => string };

// TUNABLE placeholder: how long a capture has to use its nonce.
export const DEFAULT_NONCE_TTL_MS = 5 * 60_000;
// TUNABLE placeholder: active unconsumed nonces one player may hold (bounds table growth per player).
export const DEFAULT_MAX_ACTIVE_NONCES = 5;

/** Thrown when the player is at the active-nonce cap; the HTTP layer maps it to 429 with Retry-After. */
export class NonceLimitError extends Error {
  readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) { super('nonce_limit'); this.name = 'NonceLimitError'; this.retryAfterSeconds = retryAfterSeconds; }
}

export async function issueNonce(deps: NonceDeps, playerId: string, riftId: string): Promise<ProofNonce> {
  const value = (deps.random ?? (() => randomBytes(24).toString('base64url')))();
  const now = deps.now(), expiresAt = now + (deps.ttlMs ?? DEFAULT_NONCE_TTL_MS);
  const res = await deps.store.insert(value, { playerId, riftId, expiresAt, usedAt: null }, deps.maxActive ?? DEFAULT_MAX_ACTIVE_NONCES, now);
  if (!res.ok) throw new NonceLimitError(Math.max(1, Math.ceil((res.oldestExpiresAt - now) / 1000)));
  return { value, expiresAt: new Date(expiresAt).toISOString() };
}

/** TTL cleanup job: run on a schedule (e.g. every minute); safe to run concurrently. */
export function pruneNonces(deps: Pick<NonceDeps, 'store' | 'now'>): Promise<number> {
  return deps.store.prune(deps.now());
}

/** Single use, unexpired, and bound to the player and Rift it was issued for. */
export function consumeNonce(deps: NonceDeps, playerId: string, riftId: string, value: string): Promise<boolean> {
  return deps.store.consume(value, playerId, riftId, deps.now());
}
