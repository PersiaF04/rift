import type { ApiResult, IdempotencyKey } from '../../api/types.ts';
import type { RiftProvider } from '../RiftProvider.ts';

export type HttpProviderOptions = {
  baseUrl: string | undefined;
  fetch?: typeof globalThis.fetch;
  traceparent?: () => string;
};

export function parseApiBaseUrl(raw: string | undefined, envName = 'EXPO_PUBLIC_API_URL'): string {
  const trimmed = raw?.trim();
  if (!trimmed) throw new Error(`${envName} is required when RIFT_PROVIDERS=http (set RIFT_PROVIDERS=replay for tests or offline)`);
  let parsed: URL;
  try { parsed = new URL(trimmed); } catch { throw new Error(`Invalid ${envName}: "${trimmed}"`); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid ${envName} protocol "${parsed.protocol}"; expected http: or https:`);
  }
  return trimmed.replace(/\/+$/, '');
}

export function createHttpProvider({ baseUrl, fetch: doFetch = globalThis.fetch, traceparent }: HttpProviderOptions): RiftProvider {
  const base = parseApiBaseUrl(baseUrl);
  async function send<T>(method: string, path: string, opts?: { body?: unknown; key?: IdempotencyKey }): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (opts?.body !== undefined) headers['content-type'] = 'application/json';
    if (opts?.key) headers['idempotency-key'] = opts.key;
    if (traceparent) headers.traceparent = traceparent();
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, { method, headers, body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined });
    } catch {
      return { ok: false, error: { kind: 'offline' } };
    }
    if (res.ok) return { ok: true, value: (res.status === 204 ? null : await res.json()) as T };
    if (res.status === 404) return { ok: false, error: { kind: 'not_found' } };
    if (res.status === 429) return { ok: false, error: { kind: 'rate_limited', retryAfterSeconds: Math.max(1, Number(res.headers.get('retry-after')) || 60) } };
    if (res.status === 400 || res.status === 409 || res.status === 422) {
      const data = await res.json().catch(() => null) as { message?: string; error?: string } | null;
      return { ok: false, error: { kind: 'invalid', message: data?.message ?? data?.error ?? res.statusText } };
    }
    return { ok: false, error: { kind: 'unavailable' } };
  }
  const seg = encodeURIComponent;
  return {
    getQuestBoard: () => send('GET', '/v1/quests/board'),
    getRift: (id) => send('GET', `/v1/rifts/${seg(id)}`),
    acceptRift: (id, key) => send('POST', `/v1/rifts/${seg(id)}/accept`, { key }),
    getProofNonce: (id) => send('POST', `/v1/rifts/${seg(id)}/nonce`),
    submitProof: (proof, key) => send('POST', '/v1/proofs', { body: proof, key }),
    getVerdict: (id) => send('GET', `/v1/proofs/${seg(id)}/verdict`),
    appeal: (id, key) => send('POST', `/v1/proofs/${seg(id)}/appeal`, { key }),
    getStatus: () => send('GET', '/v1/player/status'),
    auditQueue: () => send('GET', '/v1/audit/queue'),
    getHousehold: () => send('GET', '/v1/household'),
    setChatOptIn: (on, key) => send('PUT', '/v1/household/chat-opt-in', { body: { chatOptIn: on }, key }),
    getProfile: () => send('GET', '/v1/player/profile'),
    saveProfile: (input, key) => send('PUT', '/v1/player/profile', { body: input, key }),
    getInbox: () => send('GET', '/v1/notifications/inbox'),
    getNotificationSettings: () => send('GET', '/v1/notifications/settings'),
    saveNotificationSettings: (settings, key) => send('PUT', '/v1/notifications/settings', { body: settings, key }),
  };
}
