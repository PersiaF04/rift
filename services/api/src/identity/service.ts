import { randomBytes } from 'node:crypto';
import type {
  ChallengeKind, IdentitySession, OAuthTokenRequest, PasskeyAssertRequest, PasskeyChallenge, PasskeyRegisterRequest,
} from '../../../../packages/contracts/src/index.ts';
import { createLiveIdentityVerifier, type LiveVerifierConfig } from './crypto.ts';
import { createReplayIdentityVerifier, type ReplayFixtures } from './fakes.ts';
import type { AccountStore, ChallengeStore, CredentialStore, IdentityVerifier, VerifyOutcome } from './port.ts';

export interface IdentityServiceDeps {
  verifier: IdentityVerifier;
  challenges: ChallengeStore;
  credentials: CredentialStore;
  accounts: AccountStore;
  rpId: string;
  now: () => number;
  challengeTtlMs?: number;
  sessionTtlMs?: number;
}

export function selectIdentityVerifier(mode: string | undefined, opts: { replay: ReplayFixtures; live?: LiveVerifierConfig }): IdentityVerifier {
  const m = mode || 'replay';
  if (m === 'replay') return createReplayIdentityVerifier(opts.replay);
  if (m === 'live' && opts.live) return createLiveIdentityVerifier(opts.live);
  throw new Error(`Unknown or unconfigured RIFT_PROVIDERS "${m}"`);
}

export function createIdentityService(deps: IdentityServiceDeps) {
  const chTtl = deps.challengeTtlMs ?? 5 * 60_000;
  const sessTtl = deps.sessionTtlMs ?? 24 * 60 * 60_000;
  const mkSession = (
    playerId: string, provider: IdentitySession['provider'], subject: string,
    claimedFromAnonymousId?: string, extra?: Partial<IdentitySession>,
  ): IdentitySession => {
    const t = deps.now();
    return {
      playerId, provider, subject, ...extra, ...(claimedFromAnonymousId ? { claimedFromAnonymousId } : {}),
      issuedAt: new Date(t).toISOString(), expiresAt: new Date(t + sessTtl).toISOString(),
    };
  };
  return {
    async issueChallenge(kind: ChallengeKind): Promise<PasskeyChallenge> {
      const challenge = randomBytes(32).toString('base64url');
      const expiresAt = deps.now() + chTtl;
      await deps.challenges.insert(challenge, { rpId: deps.rpId, kind, expiresAt, usedAt: null });
      return { challenge, rpId: deps.rpId, kind, expiresAt: new Date(expiresAt).toISOString() };
    },
    async registerPasskey(req: PasskeyRegisterRequest): Promise<VerifyOutcome<IdentitySession>> {
      const ch = await deps.challenges.consume(req.challenge, 'register', deps.now());
      if (!ch) return { ok: false, code: 'expired_challenge' };
      const v = await deps.verifier.verifyPasskeyRegister(req, ch);
      if (!v.ok) return v;
      if (await deps.credentials.find(v.value.credentialId)) return { ok: false, code: 'invalid_credential' };
      const acc = await deps.accounts.resolveOrClaim('passkey', v.value.credentialId, req.anonymousPlayerId);
      if (!acc.ok) return acc;
      const saved = await deps.credentials.save({
        credentialId: v.value.credentialId, playerId: acc.value.playerId,
        publicKey: v.value.publicKey, signCount: v.value.signCount,
      });
      if (!saved) {
        await deps.accounts.release?.('passkey', v.value.credentialId, acc.value.claimedFromAnonymousId);
        return { ok: false, code: 'invalid_credential' };
      }
      return { ok: true, value: mkSession(acc.value.playerId, 'passkey', v.value.credentialId, acc.value.claimedFromAnonymousId) };
    },
    async assertPasskey(req: PasskeyAssertRequest): Promise<VerifyOutcome<IdentitySession>> {
      const ch = await deps.challenges.consume(req.challenge, 'assert', deps.now());
      if (!ch) return { ok: false, code: 'expired_challenge' };
      const cred = await deps.credentials.find(req.credentialId);
      if (!cred) return { ok: false, code: 'invalid_credential' };
      const v = await deps.verifier.verifyPasskeyAssert(req, ch, cred.publicKey);
      if (!v.ok) return v;
      if (!(await deps.credentials.advanceSignCount(cred.credentialId, v.value.signCount))) return { ok: false, code: 'sign_count_replay' };
      return { ok: true, value: mkSession(cred.playerId, 'passkey', cred.credentialId) };
    },
    async signInWithOAuth(req: OAuthTokenRequest): Promise<VerifyOutcome<IdentitySession>> {
      const v = await deps.verifier.verifyOAuthToken(req);
      if (!v.ok) return v;
      const acc = await deps.accounts.resolveOrClaim(v.value.provider, v.value.subject, req.anonymousPlayerId);
      if (!acc.ok) return acc;
      return {
        ok: true,
        value: mkSession(acc.value.playerId, v.value.provider, v.value.subject, acc.value.claimedFromAnonymousId, { emailVerified: v.value.emailVerified }),
      };
    },
  };
}
