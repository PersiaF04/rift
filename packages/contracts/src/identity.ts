export const IDENTITY_CONTRACT_VERSION = '0.2.0';

export type OAuthProvider = 'apple' | 'google';
export type IdentityProvider = 'passkey' | OAuthProvider;
export type ChallengeKind = 'register' | 'assert';

export interface PasskeyChallenge {
  challenge: string;
  rpId: string;
  expiresAt: string;
  kind: ChallengeKind;
}

export interface PasskeyRegisterRequest {
  challenge: string;
  credentialId: string;
  publicKey: string;
  clientDataJSON: string;
  authenticatorData: string;
  /** base64url CBOR {fmt, attStmt, authData}; the server only accepts fmt "none". */
  attestationObject?: string;
  anonymousPlayerId?: string;
}

export interface PasskeyChallengeRequest {
  kind: ChallengeKind;
}

export interface OAuthNonceRequest {
  provider: OAuthProvider;
}

export interface OAuthNonceResponse {
  nonce: string;
  expiresAt: string;
}

export interface PasskeyAssertRequest {
  challenge: string;
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}

export interface OAuthTokenRequest {
  provider: OAuthProvider;
  idToken: string;
  nonce: string;
  anonymousPlayerId?: string;
}

export interface IdentitySession {
  playerId: string;
  provider: IdentityProvider;
  subject: string;
  emailVerified?: boolean;
  claimedFromAnonymousId?: string;
  issuedAt: string;
  expiresAt: string;
}

export type AuthErrorCode =
  | 'invalid_challenge'
  | 'expired_challenge'
  | 'invalid_credential'
  | 'sign_count_replay'
  | 'invalid_token'
  | 'audience_mismatch'
  | 'nonce_mismatch'
  | 'account_exists'
  | 'provider_unavailable';

/** HTTP status for each auth error; unknown codes must be treated as 500 by callers. */
export const AUTH_ERROR_STATUS: Readonly<Record<AuthErrorCode, number>> = Object.freeze({
  invalid_challenge: 400,
  expired_challenge: 400,
  invalid_credential: 401,
  sign_count_replay: 401,
  invalid_token: 401,
  audience_mismatch: 401,
  nonce_mismatch: 401,
  account_exists: 409,
  provider_unavailable: 503,
});

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const reqStr = (o: Record<string, unknown>, k: string, max = 4096): string | null => {
  if (!Object.hasOwn(o, k)) return null;
  const v = o[k];
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : null;
};

const optStr = (o: Record<string, unknown>, k: string, max = 128): string | undefined | null => {
  if (!Object.hasOwn(o, k) || o[k] === undefined) return undefined;
  const v = o[k];
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : null;
};

export function parsePasskeyRegisterRequest(input: unknown): ParseResult<PasskeyRegisterRequest> {
  if (!isRecord(input)) return { ok: false, error: 'body must be an object' };
  const challenge = reqStr(input, 'challenge', 256);
  const credentialId = reqStr(input, 'credentialId', 512);
  const publicKey = reqStr(input, 'publicKey', 4096);
  const clientDataJSON = reqStr(input, 'clientDataJSON', 4096);
  const authenticatorData = reqStr(input, 'authenticatorData', 4096);
  const attestationObject = optStr(input, 'attestationObject', 8192);
  const anonymousPlayerId = optStr(input, 'anonymousPlayerId');
  if (!challenge || !credentialId || !publicKey || !clientDataJSON || !authenticatorData || attestationObject === null || anonymousPlayerId === null) {
    return { ok: false, error: 'invalid passkey register payload' };
  }
  return {
    ok: true,
    value: {
      challenge,
      credentialId,
      publicKey,
      clientDataJSON,
      authenticatorData,
      ...(attestationObject ? { attestationObject } : {}),
      ...(anonymousPlayerId ? { anonymousPlayerId } : {}),
    },
  };
}

export function parsePasskeyAssertRequest(input: unknown): ParseResult<PasskeyAssertRequest> {
  if (!isRecord(input)) return { ok: false, error: 'body must be an object' };
  const challenge = reqStr(input, 'challenge', 256);
  const credentialId = reqStr(input, 'credentialId', 512);
  const clientDataJSON = reqStr(input, 'clientDataJSON', 4096);
  const authenticatorData = reqStr(input, 'authenticatorData', 4096);
  const signature = reqStr(input, 'signature', 2048);
  if (!challenge || !credentialId || !clientDataJSON || !authenticatorData || !signature) {
    return { ok: false, error: 'invalid passkey assert payload' };
  }
  return { ok: true, value: { challenge, credentialId, clientDataJSON, authenticatorData, signature } };
}

export function parseOAuthTokenRequest(input: unknown): ParseResult<OAuthTokenRequest> {
  if (!isRecord(input)) return { ok: false, error: 'body must be an object' };
  const provider = Object.hasOwn(input, 'provider') ? input.provider : null;
  if (provider !== 'apple' && provider !== 'google') return { ok: false, error: 'provider must be apple or google' };
  const idToken = reqStr(input, 'idToken', 8192);
  const nonce = reqStr(input, 'nonce', 256);
  const anonymousPlayerId = optStr(input, 'anonymousPlayerId');
  if (!idToken || !nonce || anonymousPlayerId === null) return { ok: false, error: 'invalid oauth token payload' };
  return { ok: true, value: { provider, idToken, nonce, ...(anonymousPlayerId ? { anonymousPlayerId } : {}) } };
}

export function parsePasskeyChallengeRequest(input: unknown): ParseResult<PasskeyChallengeRequest> {
  if (!isRecord(input)) return { ok: false, error: 'body must be an object' };
  const kind = Object.hasOwn(input, 'kind') ? input.kind : null;
  if (kind !== 'register' && kind !== 'assert') return { ok: false, error: 'kind must be register or assert' };
  return { ok: true, value: { kind } };
}

export function parseOAuthNonceRequest(input: unknown): ParseResult<OAuthNonceRequest> {
  if (!isRecord(input)) return { ok: false, error: 'body must be an object' };
  const provider = Object.hasOwn(input, 'provider') ? input.provider : null;
  if (provider !== 'apple' && provider !== 'google') return { ok: false, error: 'provider must be apple or google' };
  return { ok: true, value: { provider } };
}

export function parseOAuthNonceResponse(input: unknown): ParseResult<OAuthNonceResponse> {
  if (!isRecord(input)) return { ok: false, error: 'body must be an object' };
  const nonce = reqStr(input, 'nonce', 256);
  const expiresAt = reqStr(input, 'expiresAt', 64);
  if (!nonce || !expiresAt || Number.isNaN(Date.parse(expiresAt))) return { ok: false, error: 'invalid oauth nonce response' };
  return { ok: true, value: { nonce, expiresAt } };
}
