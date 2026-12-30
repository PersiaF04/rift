import type { AccountSession, ApiError, ApiResult, AuthResult, IdempotencyKey } from '../../api/types.ts';
import type { RiftProvider } from '../RiftProvider.ts';
/** Where the session token from `POST /v1/auth/anonymous` lives between calls. */
export interface SessionTokenStore { get(): Promise<string | undefined>; set(token: string): Promise<void> }
/** Holds the token for this run of the app only; a persistent (keychain) store is injected in its place when one exists. */
export function createMemoryTokenStore(): SessionTokenStore {
  let token: string | undefined;
  return { get: async () => token, set: async (t) => { token = t; } };
}
export type HttpProviderOptions = {
  baseUrl: string | undefined; fetch?: typeof globalThis.fetch; traceparent?: () => string;
  /** The key for the one `POST /v1/auth/anonymous` that mints the session (expo-crypto in the app). */
  newKey?: () => IdempotencyKey; tokens?: SessionTokenStore;
};
export function parseApiBaseUrl(raw: string | undefined, envName = 'EXPO_PUBLIC_API_URL'): string {
  const trimmed = raw?.trim();
  if (!trimmed) throw new Error(`${envName} is required when RIFT_PROVIDERS=http (set RIFT_PROVIDERS=replay for tests or offline)`);
  let parsed: URL;
  try { parsed = new URL(trimmed); } catch { throw new Error(`Invalid ${envName}: "${trimmed}"`); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error(`Invalid ${envName} protocol "${parsed.protocol}"; expected http: or https:`);
  return trimmed.replace(/\/+$/, '');
}

const INVALID_STATUS = new Set([400, 409, 422]);
const text = (v: unknown): v is string => typeof v === 'string';
/** The API answers `{ error: { code, message } }` (services/api/src/http/router.ts); a bare message is kept for proxies. */
function invalidError(data: { message?: unknown; error?: unknown } | null, statusText: string): ApiError {
  const envelope = (data?.error && typeof data.error === 'object' ? data.error : {}) as { code?: unknown; message?: unknown };
  const message = [envelope.message, data?.message, data?.error].find(text) ?? statusText;
  return { kind: 'invalid', message, ...(text(envelope.code) ? { code: envelope.code } : {}) };
}
async function parseError(res: Response): Promise<ApiResult<never>> {
  if (res.status === 404) return { ok: false, error: { kind: 'not_found' } };
  if (res.status === 429) return { ok: false, error: { kind: 'rate_limited', retryAfterSeconds: Math.max(1, Number(res.headers.get('retry-after')) || 60) } };
  if (INVALID_STATUS.has(res.status)) {
    const data = await res.json().catch(() => null) as { message?: unknown; error?: unknown } | null;
    return { ok: false, error: invalidError(data, res.statusText) };
  }
  return { ok: false, error: { kind: 'unavailable' } };
}
function buildHeaders(opts: { body?: unknown; key?: IdempotencyKey } | undefined, traceparent?: () => string, token?: string): Record<string, string> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts?.body !== undefined) headers['content-type'] = 'application/json';
  if (opts?.key) headers['idempotency-key'] = opts.key;
  if (traceparent) headers.traceparent = traceparent();
  return headers;
}
type Body = { body?: unknown; key?: IdempotencyKey };
const defaultKey = () => globalThis.crypto.randomUUID() as IdempotencyKey;
export function createHttpProvider({ baseUrl, fetch: doFetch = globalThis.fetch, traceparent, newKey = defaultKey, tokens = createMemoryTokenStore() }: HttpProviderOptions): RiftProvider {
  const base = parseApiBaseUrl(baseUrl);
  async function call<T>(method: string, path: string, opts: Body | undefined, token: string | undefined): Promise<ApiResult<T>> {
    let res: Response;
    try { res = await doFetch(`${base}${path}`, { method, headers: buildHeaders(opts, traceparent, token), body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined }); }
    catch { return { ok: false, error: { kind: 'offline' } }; }
    if (!res.ok) return parseError(res);
    if (res.status === 204) return { ok: true, value: null as T };
    try { return { ok: true, value: await res.json() as T }; }
    catch { return { ok: false, error: { kind: 'unavailable' } }; }
  }
  // One anonymous player per install: concurrent first calls share one request, and a failed one keeps its key, so
  // a retry after a lost reply gets the same player back (the server replays the key) instead of minting a second.
  let anonKey: IdempotencyKey | undefined;
  let pending: Promise<ApiResult<string>> | undefined;
  async function mint(): Promise<ApiResult<string>> {
    anonKey ??= newKey();
    const res = await call<{ token?: unknown }>('POST', '/v1/auth/anonymous', { key: anonKey }, undefined);
    if (!res.ok) return res;
    if (typeof res.value?.token !== 'string') return { ok: false, error: { kind: 'unavailable' } };
    await tokens.set(res.value.token);
    return { ok: true, value: res.value.token };
  }
  async function session(): Promise<ApiResult<string>> {
    const saved = await tokens.get();
    if (saved) return { ok: true, value: saved };
    pending ??= mint().finally(() => { pending = undefined; });
    return pending;
  }
  /** Every `/v1` call carries the session as `Authorization: Bearer`; no session, no call. */
  async function send<T>(method: string, path: string, opts?: Body): Promise<ApiResult<T>> {
    const token = await session();
    return token.ok ? call<T>(method, path, opts, token.value) : token;
  }
  const seg = encodeURIComponent;
  return {
    getQuestBoard: () => send('GET', '/v1/quests/board'),
    addQuest: (quest, key) => send('POST', '/v1/quests', { body: quest, key }),
    getRift: (id) => send('GET', `/v1/rifts/${seg(id)}`),
    acceptRift: (id, key) => send('POST', `/v1/rifts/${seg(id)}/accept`, { key }),
    getProofNonce: (id) => send('POST', `/v1/rifts/${seg(id)}/nonce`),
    submitProof: (proof, key) => send('POST', '/v1/proofs', { body: proof, key }),
    getVerdict: (id) => send('GET', `/v1/proofs/${seg(id)}/verdict`),
    appeal: (id, key) => send('POST', `/v1/proofs/${seg(id)}/appeal`, { key }),
    getAppeals: () => send('GET', '/v1/appeals'),
    getStatus: () => send('GET', '/v1/player/status'),
    getRankTrial: () => send('GET', '/v1/player/rank-trial'),
    startRankTrial: (key) => send('POST', '/v1/player/rank-trial', { key }),
    auditQueue: () => send('GET', '/v1/audit/queue'),
    getHousehold: () => send('GET', '/v1/household'),
    setChatOptIn: (on, key) => send('PUT', '/v1/household/chat-opt-in', { body: { chatOptIn: on }, key }),
    saveHouseholdRota: (name, members, chores, key) => send('PUT', '/v1/household/rota', { body: { name, members, chores }, key }),
    claimSlot: (day, key) => send('POST', '/v1/household/rota/claim', { body: { day }, key }),
    requestSwap: (day, withMemberId, key) => send('POST', '/v1/household/rota/swaps', { body: { day, withMemberId }, key }),
    respondSwap: (swapId, accept, key) => send('POST', `/v1/household/rota/swaps/${seg(swapId)}`, { body: { accept }, key }),
    getLinkedServices: () => send('GET', '/v1/services'),
    connectService: (serviceId, key) => send('POST', `/v1/services/${seg(serviceId)}/connect`, { key }),
    disconnectService: (serviceId, key) => send('DELETE', `/v1/services/${seg(serviceId)}/connect`, { key }),
    createHousehold: (input, key) => send('POST', '/v1/household', { body: input, key }),
    joinHousehold: (code, key) => send('POST', '/v1/household/join', { body: { code }, key }),
    rotateInvite: (key) => send('POST', '/v1/household/invite/rotate', { key }),
    linkHouseChat: (input, key) => send('PUT', '/v1/household/chat-link', { body: input, key }),
    unlinkHouseChat: (key) => send('DELETE', '/v1/household/chat-link', { key }),
    reviewSpotCheck: (proofId, decision, key) => send('POST', `/v1/household/spot-checks/${seg(proofId)}`, { body: { decision }, key }),
    getLedger: () => send('GET', '/v1/ledger'),
    shareLedger: (id, key) => send('POST', `/v1/ledger/${seg(id)}/share`, { key }),
    getPaywallOffer: () => send('GET', '/v1/billing/offer'),
    getEchoes: () => send('GET', '/v1/echoes'),
    getProfile: () => send('GET', '/v1/player/profile'),
    saveProfile: (input, key) => send('PUT', '/v1/player/profile', { body: input, key }),
    submitProblemReport: (report, key) => send('POST', '/v1/feedback/reports', { body: report, key }),
    getKeeperSettings: () => send('GET', '/v1/keeper/settings'),
    saveKeeperSettings: (settings, key) => send('PUT', '/v1/keeper/settings', { body: settings, key }),
    getSocial: () => send('GET', '/v1/social'),
    challengeDuel: (opponentId, key) => send('POST', '/v1/duels', { body: { opponentId }, key }),
    respondDuel: (duelId, action, key) => send('POST', `/v1/duels/${seg(duelId)}/${seg(action)}`, { key }),
    getInbox: () => send('GET', '/v1/notifications/inbox'),
    getNotificationSettings: () => send('GET', '/v1/notifications/settings'),
    saveNotificationSettings: (settings, key) => send('PUT', '/v1/notifications/settings', { body: settings, key }),
    getAccount: () => send('GET', '/v1/account'),
    async authenticate(req, key): Promise<AuthResult> {
      const res = await send<AccountSession>('POST', '/v1/auth/session', { body: req, key });
      if (res.ok) return res;
      const kind = res.error.kind === 'offline' ? 'network' : res.error.kind === 'invalid' ? 'account_exists' : 'unavailable';
      return { ok: false, error: { kind, provider: req.provider } };
    },
    getPrivacySummary: () => send('GET', '/v1/privacy/summary'),
    exportData: (key) => send('POST', '/v1/privacy/export', { key }),
    // The screen calls this only once the player typed its phrase; the API wants DELETION_CONFIRMATION (services/api/src/account/deletion.ts) on the wire.
    deleteAccount: (key) => send('POST', '/v1/privacy/delete', { body: { confirmation: 'DELETE MY ACCOUNT' }, key }),
  };
}
