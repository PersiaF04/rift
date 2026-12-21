import type { ApiResult, LinkedService } from '../api/types.ts';

export type ServiceView = { badge: string; note: string; action: string; intent?: 'connect' | 'disconnect'; alert?: boolean; busy?: boolean };

// S28: plain-word status and action per service; auth_failed and revoked are designed outcomes.
export function serviceView(s: LinkedService): ServiceView {
  switch (s.status) {
    case 'disconnected': return { badge: 'Not linked', note: 'Connect to verify quests from this service.', action: 'Connect', intent: 'connect' };
    case 'connecting': return { badge: 'Connecting', note: 'Waiting for the service to confirm.', action: 'Connecting', busy: true };
    case 'connected': return { badge: 'Connected', action: 'Disconnect', intent: 'disconnect',
      note: s.handle ? `Linked as ${s.handle}. Past XP stays if you disconnect.` : 'Linked. Past XP stays if you disconnect.' };
    case 'auth_failed': return { badge: 'Auth failed', note: s.note ?? "Sign-in didn't finish. Nothing was changed.", action: 'Retry', intent: 'connect', alert: true };
    case 'revoked': return { badge: 'Access revoked', action: 'Reconnect', intent: 'connect', alert: true,
      note: s.note ?? 'Access was revoked at the service. Past XP is safe. Reconnect to verify new quests.' };
  }
}

export const serviceLine = (s: LinkedService) => `${s.name}: ${serviceView(s).badge}`;
export const afterConnect = (s: LinkedService, r: ApiResult<LinkedService>): LinkedService =>
  r.ok ? r.value : { ...s, status: 'auth_failed', note: r.error.kind === 'offline' ? "You're offline. Sign-in didn't finish." : "Sign-in didn't finish. Try again." };
export const afterDisconnect = (s: LinkedService, r: ApiResult<LinkedService>): LinkedService =>
  r.ok ? r.value : { ...s, note: r.error.kind === 'offline' ? "You're offline. Still connected." : "Couldn't disconnect. Try again." };
export const primaryServiceId = (list: readonly LinkedService[]) => list.find((s) => serviceView(s).intent === 'connect')?.id;
export const previewServices = (list: readonly LinkedService[], preview?: string): LinkedService[] =>
  preview === 'auth_failed' || preview === 'revoked' ? list.map((s) => ({ ...s, status: preview, note: undefined })) : [...list];
