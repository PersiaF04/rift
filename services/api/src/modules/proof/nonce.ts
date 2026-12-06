import { randomBytes } from 'node:crypto';
import type { ProofNonce } from './types.ts';

export type NonceRecord = { playerId: string; riftId: string; expiresAt: number; usedAt: number | null };

/** Port. A SQL store consumes with `UPDATE nonces SET used_at = $now WHERE ... AND used_at IS NULL AND expires_at > $now`. */
export interface NonceStore {
  insert(value: string, rec: NonceRecord): Promise<void>;
  /** Atomically marks the nonce used; true only for the first valid caller. */
  consume(value: string, playerId: string, riftId: string, now: number): Promise<boolean>;
}

export function createMemoryNonceStore(): NonceStore {
  const rows = new Map<string, NonceRecord>();
  return {
    async insert(value, rec) {
      if (rows.has(value)) throw new Error('unique violation: nonce');
      rows.set(value, { ...rec });
    },
    async consume(value, playerId, riftId, now) {
      const r = rows.get(value);
      if (!r || r.usedAt !== null || r.expiresAt <= now || r.playerId !== playerId || r.riftId !== riftId) return false;
      r.usedAt = now;
      return true;
    },
  };
}

export type NonceDeps = { store: NonceStore; now: () => number; ttlMs?: number; random?: () => string };

// TUNABLE placeholder: how long a capture has to use its nonce.
export const DEFAULT_NONCE_TTL_MS = 5 * 60_000;

export async function issueNonce(deps: NonceDeps, playerId: string, riftId: string): Promise<ProofNonce> {
  const value = (deps.random ?? (() => randomBytes(24).toString('base64url')))();
  const expiresAt = deps.now() + (deps.ttlMs ?? DEFAULT_NONCE_TTL_MS);
  await deps.store.insert(value, { playerId, riftId, expiresAt, usedAt: null });
  return { value, expiresAt: new Date(expiresAt).toISOString() };
}

/** Single use, unexpired, and bound to the player and Rift it was issued for. */
export function consumeNonce(deps: NonceDeps, playerId: string, riftId: string, value: string): Promise<boolean> {
  return deps.store.consume(value, playerId, riftId, deps.now());
}
