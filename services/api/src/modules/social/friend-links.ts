import { randomBytes } from 'node:crypto';
import {
  assertPrivacy, canonicalPair, DEFAULT_PRIVACY,
  type BlockPort, type Friendship, type FriendStore, type PrivacyLevel,
} from './friends.ts';

export const DEFAULT_LINK_TTL_MS = 7 * 24 * 60 * 60_000;
export type FriendLink = { token: string; creatorId: string; expiresAt: number; usedAt: number | null; usedBy: string | null };

/** SQL enforces PK(token) and single-use conditional UPDATE on used_at IS NULL AND expires_at > $now. */
export interface FriendLinkStore {
  insertLink(link: FriendLink): Promise<void>;
  getLink(token: string): Promise<FriendLink | null>;
  consumeLink(token: string, redeemerId: string, now: number): Promise<FriendLink | null>;
}
export type FriendLinkDeps = {
  links: FriendLinkStore; friends: FriendStore; blocks: BlockPort;
  now: () => number; random?: () => string; linkTtlMs?: number;
};

export function createMemoryFriendLinkStore(): FriendLinkStore {
  const rows = new Map<string, FriendLink>();
  return {
    async insertLink(link) {
      if (rows.has(link.token)) throw new Error('unique violation: friend_link');
      rows.set(link.token, { ...link });
    },
    async getLink(token) { const l = rows.get(token); return l ? { ...l } : null; },
    async consumeLink(token, redeemerId, now) {
      const l = rows.get(token);
      if (!l || l.usedAt !== null || l.expiresAt <= now) return null;
      l.usedAt = now; l.usedBy = redeemerId;
      return { ...l };
    },
  };
}

export async function createFriendLink(deps: FriendLinkDeps, creatorId: string, ttlMs?: number): Promise<FriendLink> {
  if (!creatorId) throw new Error('friends: creatorId is required');
  const link: FriendLink = {
    token: (deps.random ?? (() => randomBytes(24).toString('base64url')))(),
    creatorId, expiresAt: deps.now() + (ttlMs ?? deps.linkTtlMs ?? DEFAULT_LINK_TTL_MS), usedAt: null, usedBy: null,
  };
  await deps.links.insertLink(link);
  return link;
}

/** The link exists, is unused and unexpired, is not the redeemer's own, and no block stands between them. */
async function assertRedeemable(deps: FriendLinkDeps, token: string, redeemerId: string, now: number): Promise<void> {
  const link = await deps.links.getLink(token);
  if (!link || link.usedAt !== null || link.expiresAt <= now) throw new Error('friends: invalid or expired link');
  if (link.creatorId === redeemerId) throw new Error('friends: cannot friend self');
  if (await deps.blocks.isBlockedEitherWay(redeemerId, link.creatorId)) throw new Error('friends: invalid or expired link');
}

/**
 * Consumes the link, then writes the accepted friendship. Atomic only on one transaction: run it in a keyed route, with
 * both stores on `inIdempotentTx(db)`, so a failed friendship write rolls the consume back and the link stays usable.
 */
export async function redeemFriendLink(
  deps: FriendLinkDeps,
  input: { idempotencyKey: string; redeemerId: string; token: string; privacy?: PrivacyLevel },
): Promise<Friendship> {
  if (!input.idempotencyKey.trim()) throw new Error('friends: idempotencyKey is required');
  const privacy = input.privacy ?? DEFAULT_PRIVACY;
  assertPrivacy(privacy);
  const existing = await deps.friends.getByIdempotencyKey(input.idempotencyKey);
  if (existing) return existing;
  const now = deps.now();
  await assertRedeemable(deps, input.token, input.redeemerId, now);
  const consumed = await deps.links.consumeLink(input.token, input.redeemerId, now);
  if (!consumed) throw new Error('friends: invalid or expired link');
  const [playerA, playerB] = canonicalPair(input.redeemerId, consumed.creatorId);
  return deps.friends.upsertFriendship({
    playerA, playerB, status: 'accepted', requesterId: input.redeemerId, idempotencyKey: input.idempotencyKey,
    privacyAToB: input.redeemerId === playerA ? privacy : DEFAULT_PRIVACY,
    privacyBToA: input.redeemerId === playerB ? privacy : DEFAULT_PRIVACY,
    createdAt: new Date(now).toISOString(),
  });
}
