import { randomBytes } from 'node:crypto';
import type {
  AuthErrorCode, ChallengeKind, IdentityProvider, OAuthProvider, OAuthTokenRequest,
  PasskeyAssertRequest, PasskeyChallenge, PasskeyRegisterRequest,
} from '../../../../packages/contracts/src/index.ts';

export type VerifyOutcome<T> = { ok: true; value: T } | { ok: false; code: AuthErrorCode; detail?: string };
export type VerifiedPasskeyRegister = { credentialId: string; publicKey: string; signCount: number };
export type VerifiedPasskeyAssert = { credentialId: string; signCount: number };
export type VerifiedOAuthIdentity = { provider: OAuthProvider; subject: string; emailVerified: boolean };

export interface IdentityVerifier {
  verifyPasskeyRegister(req: PasskeyRegisterRequest, ch: PasskeyChallenge): Promise<VerifyOutcome<VerifiedPasskeyRegister>>;
  verifyPasskeyAssert(req: PasskeyAssertRequest, ch: PasskeyChallenge, storedPublicKey: string): Promise<VerifyOutcome<VerifiedPasskeyAssert>>;
  verifyOAuthToken(req: OAuthTokenRequest): Promise<VerifyOutcome<VerifiedOAuthIdentity>>;
}

export type ChallengeRecord = { rpId: string; kind: ChallengeKind; expiresAt: number; usedAt: number | null };
export interface ChallengeStore {
  insert(challenge: string, rec: ChallengeRecord): Promise<void>;
  consume(challenge: string, kind: ChallengeKind, now: number): Promise<PasskeyChallenge | null>;
}

export function createMemoryChallengeStore(): ChallengeStore {
  const rows = new Map<string, ChallengeRecord>();
  return {
    async insert(challenge, rec) {
      if (rows.has(challenge)) throw new Error('unique violation: challenge');
      rows.set(challenge, { ...rec });
    },
    async consume(challenge, kind, now) {
      const r = rows.get(challenge);
      if (!r || r.usedAt !== null || r.expiresAt <= now || r.kind !== kind) return null;
      r.usedAt = now;
      return { challenge, rpId: r.rpId, kind: r.kind, expiresAt: new Date(r.expiresAt).toISOString() };
    },
  };
}

export type StoredCredential = { credentialId: string; playerId: string; publicKey: string; signCount: number };
export interface CredentialStore {
  save(cred: StoredCredential): Promise<boolean>;
  find(credentialId: string): Promise<StoredCredential | null>;
  advanceSignCount(credentialId: string, nextCount: number): Promise<boolean>;
}

export function createMemoryCredentialStore(): CredentialStore {
  const rows = new Map<string, StoredCredential>();
  return {
    async save(cred) {
      if (rows.has(cred.credentialId)) return false;
      rows.set(cred.credentialId, { ...cred });
      return true;
    },
    async find(credentialId) { const r = rows.get(credentialId); return r ? { ...r } : null; },
    async advanceSignCount(credentialId, nextCount) {
      const r = rows.get(credentialId);
      if (!r || ((r.signCount > 0 || nextCount > 0) && nextCount <= r.signCount)) return false;
      r.signCount = nextCount;
      return true;
    },
  };
}

export interface AccountStore {
  resolveOrClaim(provider: IdentityProvider, subject: string, anonymousPlayerId?: string):
    Promise<VerifyOutcome<{ playerId: string; claimedFromAnonymousId?: string }>>;
  release?(provider: IdentityProvider, subject: string, anonymousPlayerId?: string): Promise<void>;
}

export function createMemoryAccountStore(nextId = () => `player_${randomBytes(8).toString('hex')}`): AccountStore {
  const byIdentity = new Map<string, string>();
  const claimedAnon = new Set<string>();
  return {
    async release(provider, subject, anonymousPlayerId) {
      byIdentity.delete(`${provider}:${subject}`);
      if (anonymousPlayerId) claimedAnon.delete(anonymousPlayerId);
    },
    async resolveOrClaim(provider, subject, anonymousPlayerId) {
      const key = `${provider}:${subject}`;
      const existing = byIdentity.get(key);
      if (existing) return anonymousPlayerId && anonymousPlayerId !== existing ? { ok: false, code: 'account_exists' } : { ok: true, value: { playerId: existing } };
      if (anonymousPlayerId) {
        if (claimedAnon.has(anonymousPlayerId)) return { ok: false, code: 'account_exists' };
        claimedAnon.add(anonymousPlayerId);
        byIdentity.set(key, anonymousPlayerId);
        return { ok: true, value: { playerId: anonymousPlayerId, claimedFromAnonymousId: anonymousPlayerId } };
      }
      const playerId = nextId();
      byIdentity.set(key, playerId);
      return { ok: true, value: { playerId } };
    },
  };
}
