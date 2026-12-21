import { randomBytes } from 'node:crypto';

export type Role = 'lead' | 'member';
export type Invite = { token: string; householdId: string; expiresAt: string; link: string; qrPayload: string };
export type InviteRecord = { token: string; householdId: string; createdBy: string; expiresAt: number; revokedAt: number | null };
export type RotaTurn = { id: string; householdId: string; assigneeId: string | null; status: 'open' | 'closed' };
export type JoinResult = { ok: true; householdId: string; role: Role }
  | { ok: false; reason: 'not_found' | 'expired' | 'revoked' | 'already_member' }
  | { ok: false; reason: 'rate_limited'; retryAfterSeconds: number };
export type LeaveResult = { ok: true; releasedTurnIds: string[] } | { ok: false; reason: 'not_member' | 'last_lead' };
export type RoleResult = { ok: true } | { ok: false; reason: 'forbidden' | 'not_found' | 'last_lead' };
export type RevokeResult = { ok: true } | { ok: false; reason: 'forbidden' | 'not_found' };

/** Port. SQL impl guards leave/setRole with SELECT ... FOR UPDATE on household_members(household_id). */
export interface HouseholdStore {
  createHousehold(householdId: string, leadId: string): Promise<void>;
  getRole(householdId: string, playerId: string): Promise<Role | null>;
  setRole(householdId: string, actorId: string, targetId: string, role: Role): Promise<RoleResult>;
  insertInvite(rec: InviteRecord): Promise<void>;
  revokeInvite(householdId: string, actorId: string, token: string, now: number): Promise<RevokeResult>;
  joinByInvite(playerId: string, token: string, now: number): Promise<JoinResult>;
  leave(householdId: string, playerId: string): Promise<LeaveResult>;
}

export function createMemoryHouseholdStore(initialTurns: RotaTurn[] = []): HouseholdStore & { turns: RotaTurn[] } {
  const members = new Map<string, Map<string, Role>>();
  const invites = new Map<string, InviteRecord>();
  const turns = initialTurns.map((t) => ({ ...t }));
  const leads = (m: Map<string, Role>) => [...m.values()].filter((r) => r === 'lead').length;

  return {
    turns,
    async createHousehold(householdId, leadId) {
      if (members.has(householdId)) throw new Error('unique violation: household');
      members.set(householdId, new Map([[leadId, 'lead']]));
    },
    async getRole(householdId, playerId) { return members.get(householdId)?.get(playerId) ?? null; },
    async setRole(householdId, actorId, targetId, role) {
      const m = members.get(householdId);
      if (!m || m.get(actorId) !== 'lead') return { ok: false, reason: 'forbidden' };
      const prev = m.get(targetId);
      if (!prev) return { ok: false, reason: 'not_found' };
      if (prev === 'lead' && role === 'member' && leads(m) <= 1) return { ok: false, reason: 'last_lead' };
      m.set(targetId, role);
      return { ok: true };
    },
    async insertInvite(rec) {
      if (invites.has(rec.token)) throw new Error('unique violation: invite');
      invites.set(rec.token, { ...rec });
    },
    async revokeInvite(householdId, actorId, token, now) {
      const m = members.get(householdId);
      if (!m || m.get(actorId) !== 'lead') return { ok: false, reason: 'forbidden' };
      const inv = invites.get(token);
      if (!inv || inv.householdId !== householdId) return { ok: false, reason: 'not_found' };
      inv.revokedAt ??= now;
      return { ok: true };
    },
    async joinByInvite(playerId, token, now) {
      const inv = invites.get(token);
      if (!inv) return { ok: false, reason: 'not_found' };
      if (inv.revokedAt !== null) return { ok: false, reason: 'revoked' };
      if (inv.expiresAt <= now) return { ok: false, reason: 'expired' };
      const m = members.get(inv.householdId);
      if (!m) return { ok: false, reason: 'not_found' };
      if (m.has(playerId)) return { ok: false, reason: 'already_member' };
      m.set(playerId, 'member');
      return { ok: true, householdId: inv.householdId, role: 'member' };
    },
    async leave(householdId, playerId) {
      const m = members.get(householdId);
      const role = m?.get(playerId);
      if (!m || !role) return { ok: false, reason: 'not_member' };
      if (role === 'lead' && leads(m) <= 1) return { ok: false, reason: 'last_lead' };
      m.delete(playerId);
      const releasedTurnIds: string[] = [];
      for (const t of turns) {
        if (t.householdId === householdId && t.assigneeId === playerId && t.status === 'open') {
          t.assigneeId = null;
          releasedTurnIds.push(t.id);
        }
      }
      return { ok: true, releasedTurnIds };
    },
  };
}

/** Join limiters run before the token lookup so invite tokens cannot be enumerated (E6.R1). */
export type JoinLimiter = { allow(key: string): { ok: true } | { ok: false; retryAfterSeconds: number } };
export type JoinLimiters = { user: JoinLimiter; ip: JoinLimiter };
export type HouseholdDeps = {
  store: HouseholdStore; now: () => number; ttlMs?: number; baseUrl?: string; random?: () => string; joinLimiters?: JoinLimiters;
};
export const DEFAULT_INVITE_TTL_MS = 7 * 24 * 60 * 60_000;
/** 128 bits of base64url is 22 characters; anything shorter is guessable. */
export const MIN_INVITE_TOKEN_CHARS = 22;

export function assertStrongInviteToken(token: string): void {
  if (!/^[A-Za-z0-9_-]+$/.test(token) || token.length < MIN_INVITE_TOKEN_CHARS) throw new Error('invite token must be >= 128-bit base64url');
}

export async function createInvite(deps: HouseholdDeps, householdId: string, actorId: string): Promise<{ ok: true; invite: Invite } | { ok: false; reason: 'forbidden' }> {
  if ((await deps.store.getRole(householdId, actorId)) !== 'lead') return { ok: false, reason: 'forbidden' };
  const token = (deps.random ?? (() => randomBytes(24).toString('base64url')))();
  assertStrongInviteToken(token);
  const expiresAt = deps.now() + (deps.ttlMs ?? DEFAULT_INVITE_TTL_MS);
  await deps.store.insertInvite({ token, householdId, createdBy: actorId, expiresAt, revokedAt: null });
  const base = (deps.baseUrl ?? 'https://rift.app').replace(/\/$/, '');
  return { ok: true, invite: { token, householdId, expiresAt: new Date(expiresAt).toISOString(), link: `${base}/invite/${token}`, qrPayload: `rift://invite/${token}` } };
}

export const revokeInvite = (deps: HouseholdDeps, householdId: string, actorId: string, token: string) => deps.store.revokeInvite(householdId, actorId, token, deps.now());
export async function joinByInvite(deps: HouseholdDeps, playerId: string, token: string, ip?: string): Promise<JoinResult> {
  const limiters = deps.joinLimiters;
  if (limiters) {
    // Fail closed: a join without a client IP shares one bucket instead of skipping the IP limit.
    for (const verdict of [limiters.user.allow(playerId), limiters.ip.allow(ip || 'unknown-ip')]) {
      if (!verdict.ok) return { ok: false, reason: 'rate_limited', retryAfterSeconds: verdict.retryAfterSeconds };
    }
  }
  return deps.store.joinByInvite(playerId, token, deps.now());
}
export const setRole = (deps: HouseholdDeps, householdId: string, actorId: string, targetId: string, role: Role) => deps.store.setRole(householdId, actorId, targetId, role);
export const leaveHousehold = (deps: HouseholdDeps, householdId: string, playerId: string) => deps.store.leave(householdId, playerId);
