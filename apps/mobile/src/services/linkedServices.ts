import type { ApiResult, IdempotencyKey } from '../api/types.ts';
import type { ScreenState } from '../states/screenState.ts';

export type ServiceId = 'github' | 'reading';
export type ServiceStatus = 'disconnected' | 'connecting' | 'connected' | 'auth_failed' | 'revoked';
export type LinkedScenario = 'normal' | 'empty' | 'error' | 'offline' | 'slow' | 'auth_failed' | 'revoked';
export type LinkedService = { id: ServiceId; name: string; scope: string; status: ServiceStatus; handle?: string; reason?: string };

export interface LinkedServicesPort {
  list(): Promise<ApiResult<LinkedService[]>>;
  connect(id: ServiceId, key: IdempotencyKey): Promise<ApiResult<LinkedService>>;
  disconnect(id: ServiceId, key: IdempotencyKey): Promise<ApiResult<LinkedService>>;
}

export type ServiceRowView = { statusLabel: string; note: string; actionLabel: string; actionKind: 'connect' | 'disconnect'; busy: boolean; isAlert: boolean };

// Status is always spelled out in words; colour is never the only signal.
export function serviceRowView(s: LinkedService): ServiceRowView {
  const rows: Record<ServiceStatus, ServiceRowView> = {
    connected: { statusLabel: 'Connected', note: s.handle ? `${s.handle} · ${s.scope}` : s.scope, actionLabel: 'Disconnect', actionKind: 'disconnect', busy: false, isAlert: false },
    connecting: { statusLabel: 'Connecting', note: 'Waiting for sign-in to finish.', actionLabel: 'Connecting', actionKind: 'connect', busy: true, isAlert: false },
    auth_failed: { statusLabel: 'Auth failed', note: s.reason ?? 'Sign-in did not finish. Past awards are safe. Retry to link.', actionLabel: 'Retry', actionKind: 'connect', busy: false, isAlert: true },
    revoked: { statusLabel: 'Access revoked', note: s.reason ?? 'Access was revoked outside RIFT. Past awards are safe. Reconnect to verify new Rifts.', actionLabel: 'Reconnect', actionKind: 'connect', busy: false, isAlert: true },
    disconnected: { statusLabel: 'Not linked', note: s.scope, actionLabel: 'Connect', actionKind: 'connect', busy: false, isAlert: false },
  };
  return rows[s.status];
}

export function primaryTarget(services: readonly LinkedService[]) {
  const next = services.find((s) => s.status === 'auth_failed' || s.status === 'revoked')
    ?? services.find((s) => s.status === 'disconnected' || s.status === 'connecting');
  if (!next) return null;
  const view = serviceRowView(next);
  return { id: next.id, label: view.actionLabel, hint: `${view.actionLabel} ${next.name}`, busy: view.busy };
}

export function toLinkedState(result: ApiResult<LinkedService[]>): ScreenState<LinkedService[]> {
  if (result.ok) return result.value.length ? { kind: 'ready', data: result.value } : { kind: 'empty' };
  if (result.error.kind === 'offline') return { kind: 'offline' };
  return { kind: 'error', retryable: result.error.kind === 'unavailable' || result.error.kind === 'rate_limited' };
}

const seed = (scenario: LinkedScenario): LinkedService[] => {
  if (scenario === 'empty') return [];
  const status: ServiceStatus = scenario === 'auth_failed' || scenario === 'revoked' ? scenario : 'connected';
  return [
    { id: 'github', name: 'GitHub', scope: 'Public commits, read-only', status, handle: status === 'connected' ? '@player' : undefined },
    { id: 'reading', name: 'Reading import', scope: 'Goodreads or StoryGraph CSV shelf', status: 'disconnected' },
  ];
};

export function createReplayLinkedServices({ scenario = 'normal', sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) }: { scenario?: LinkedScenario; sleep?: (ms: number) => Promise<void> } = {}): LinkedServicesPort {
  let items = seed(scenario);
  const applied = new Map<IdempotencyKey, ApiResult<LinkedService>>();
  const reply = async <T>(fn: () => T): Promise<ApiResult<T>> => {
    await sleep(scenario === 'slow' ? 1500 : 120);
    if (scenario === 'offline') return { ok: false, error: { kind: 'offline' } };
    if (scenario === 'error') return { ok: false, error: { kind: 'unavailable' } };
    return { ok: true, value: fn() };
  };
  const mutate = async (id: ServiceId, key: IdempotencyKey, next: (s: LinkedService) => LinkedService) => {
    const seen = applied.get(key);
    if (seen) return seen;
    const res = await reply(() => {
      const base = items.find((s) => s.id === id) ?? { id, name: id === 'github' ? 'GitHub' : 'Reading import', scope: 'Public commits, read-only', status: 'disconnected' as const };
      const updated = next(base);
      items = items.some((s) => s.id === id) ? items.map((s) => (s.id === id ? updated : s)) : [...items, updated];
      return updated;
    });
    if (res.ok) applied.set(key, res);
    return res;
  };
  return {
    list: () => reply(() => items.map((s) => ({ ...s }))),
    connect: (id, key) => mutate(id, key, (s) => ({ ...s, status: 'connected', handle: id === 'github' ? '@player' : 'shelf.csv', reason: undefined })),
    disconnect: (id, key) => mutate(id, key, (s) => ({ ...s, status: 'disconnected', handle: undefined, reason: undefined })),
  };
}

export function previewLinkedState(kind?: string): ScreenState<LinkedService[]> | undefined {
  if (kind === 'empty' || kind === 'loading' || kind === 'offline') return { kind };
  if (kind === 'error') return { kind: 'error', retryable: true };
  if (kind === 'auth_failed' || kind === 'revoked') return { kind: 'ready', data: seed(kind) };
  return undefined;
}
