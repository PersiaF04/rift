export const PRIVACY_LEVELS = new Set(['minimal', 'summary', 'full'] as const);
export type PrivacyLevel = typeof PRIVACY_LEVELS extends Set<infer T> ? T : never;
export type FriendField = 'rank' | 'xp' | 'rifts' | 'ledger';
export const DEFAULT_PRIVACY: PrivacyLevel = 'summary';

export type PlayerSummary = { id: string; handle: string };
export type Friendship = {
  playerA: string; playerB: string; status: 'pending' | 'accepted'; requesterId: string;
  idempotencyKey: string; privacyAToB: PrivacyLevel; privacyBToA: PrivacyLevel; createdAt: string;
};
export type FriendEntry = { friendId: string; myPrivacy: PrivacyLevel; theirPrivacy: PrivacyLevel };

/** Structurally compatible with SafetyStore.isBlockedEitherWay. */
export interface BlockPort { isBlockedEitherWay(a: string, b: string): Promise<boolean>; }
export interface PlayerHandlePort { findByHandle(normalizedHandle: string): Promise<PlayerSummary | null>; }
/** SQL enforces a per-pair advisory lock at READ COMMITTED (FRIEND_ISOLATION) + PK(player_a, player_b) + UNIQUE(idempotency_key). */
export interface FriendStore {
  getByIdempotencyKey(key: string): Promise<Friendship | null>;
  upsertFriendship(rec: Friendship): Promise<Friendship>;
  acceptFriendship(a: string, b: string, accepterId: string, privacy: PrivacyLevel): Promise<Friendship | null>;
  updatePrivacy(ownerId: string, friendId: string, level: PrivacyLevel): Promise<Friendship | null>;
  listFriendships(playerId: string): Promise<Friendship[]>;
}
export type FriendDeps = { store: FriendStore; handles: PlayerHandlePort; blocks: BlockPort; now: () => number };

export const canonicalPair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);
const pairKey = (a: string, b: string) => canonicalPair(a, b).join('\0');
const setSide = (f: Friendship, actorId: string, level: PrivacyLevel) => { if (actorId === f.playerA) f.privacyAToB = level; else f.privacyBToA = level; };

export function assertPrivacy(level: PrivacyLevel): void {
  if (!PRIVACY_LEVELS.has(level)) throw new Error(`friends: unknown privacy level ${String(level)}`);
}
export function normalizeHandle(raw: string): string {
  const h = raw.trim().replace(/^@/, '').toLowerCase();
  if (!h) throw new Error('friends: handle is required');
  return h;
}
export const canSeeField = (level: PrivacyLevel, field: FriendField): boolean =>
  field === 'rank' || (field === 'xp' ? level !== 'minimal' : level === 'full');

export function createMemoryFriendStore(): FriendStore {
  const byPair = new Map<string, Friendship>(), byKey = new Map<string, Friendship>();
  return {
    async getByIdempotencyKey(key) { const f = byKey.get(key); return f ? { ...f } : null; },
    async upsertFriendship(rec) {
      const dup = byKey.get(rec.idempotencyKey);
      if (dup) return { ...dup };
      const k = pairKey(rec.playerA, rec.playerB), cur = byPair.get(k);
      const next: Friendship = cur
        ? { ...cur, status: cur.status === 'accepted' || rec.status === 'accepted' || cur.requesterId !== rec.requesterId ? 'accepted' : 'pending' }
        : { ...rec };
      if (cur) setSide(next, rec.requesterId, rec.requesterId === rec.playerA ? rec.privacyAToB : rec.privacyBToA);
      byPair.set(k, next); byKey.set(rec.idempotencyKey, next);
      return { ...next };
    },
    async acceptFriendship(a, b, accepterId, privacy) {
      const cur = byPair.get(pairKey(a, b));
      if (!cur || cur.status !== 'pending' || cur.requesterId === accepterId) return null;
      cur.status = 'accepted'; setSide(cur, accepterId, privacy); return { ...cur };
    },
    async updatePrivacy(ownerId, friendId, level) {
      const cur = byPair.get(pairKey(ownerId, friendId));
      if (!cur || cur.status !== 'accepted') return null;
      setSide(cur, ownerId, level); return { ...cur };
    },
    async listFriendships(id) { return [...byPair.values()].filter((f) => f.playerA === id || f.playerB === id).map((f) => ({ ...f })); },
  };
}

export async function findPlayerByHandle(deps: FriendDeps, viewerId: string, handle: string): Promise<PlayerSummary | null> {
  const player = await deps.handles.findByHandle(normalizeHandle(handle));
  return !player || (await deps.blocks.isBlockedEitherWay(viewerId, player.id)) ? null : player;
}

export async function addFriendByHandle(deps: FriendDeps, input: { idempotencyKey: string; requesterId: string; handle: string; privacy?: PrivacyLevel }): Promise<Friendship> {
  if (!input.idempotencyKey.trim()) throw new Error('friends: idempotencyKey is required');
  const privacy = input.privacy ?? DEFAULT_PRIVACY;
  assertPrivacy(privacy);
  const existing = await deps.store.getByIdempotencyKey(input.idempotencyKey);
  if (existing) return existing;
  const target = await findPlayerByHandle(deps, input.requesterId, input.handle);
  if (!target) throw new Error('friends: player not found');
  if (target.id === input.requesterId) throw new Error('friends: cannot friend self');
  const [playerA, playerB] = canonicalPair(input.requesterId, target.id);
  return deps.store.upsertFriendship({
    playerA, playerB, status: 'pending', requesterId: input.requesterId, idempotencyKey: input.idempotencyKey,
    privacyAToB: input.requesterId === playerA ? privacy : DEFAULT_PRIVACY,
    privacyBToA: input.requesterId === playerB ? privacy : DEFAULT_PRIVACY,
    createdAt: new Date(deps.now()).toISOString(),
  });
}

export async function acceptFriendRequest(deps: FriendDeps, accepterId: string, requesterId: string, privacy: PrivacyLevel = DEFAULT_PRIVACY): Promise<Friendship> {
  assertPrivacy(privacy);
  if (await deps.blocks.isBlockedEitherWay(accepterId, requesterId)) throw new Error('friends: request not found');
  const accepted = await deps.store.acceptFriendship(accepterId, requesterId, accepterId, privacy);
  if (!accepted) throw new Error('friends: request not found');
  return accepted;
}

export async function setFriendPrivacy(deps: FriendDeps, ownerId: string, friendId: string, level: PrivacyLevel): Promise<Friendship> {
  assertPrivacy(level);
  if (await deps.blocks.isBlockedEitherWay(ownerId, friendId)) throw new Error('friends: friendship not found');
  const updated = await deps.store.updatePrivacy(ownerId, friendId, level);
  if (!updated) throw new Error('friends: friendship not found');
  return updated;
}

export async function listFriends(deps: FriendDeps, viewerId: string): Promise<FriendEntry[]> {
  const out: FriendEntry[] = [];
  for (const f of await deps.store.listFriendships(viewerId)) {
    if (f.status !== 'accepted') continue;
    const isA = viewerId === f.playerA, friendId = isA ? f.playerB : f.playerA;
    if (await deps.blocks.isBlockedEitherWay(viewerId, friendId)) continue;
    out.push({ friendId, myPrivacy: isA ? f.privacyAToB : f.privacyBToA, theirPrivacy: isA ? f.privacyBToA : f.privacyAToB });
  }
  return out;
}
