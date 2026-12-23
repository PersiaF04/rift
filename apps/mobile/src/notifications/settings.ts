import type { ApiError, ApiResult, NotificationKind, NotificationSettings } from '../api/types.ts';
import type { StringKey } from '../i18n/index.ts';
import { notificationKinds } from './deepLinks.ts';

// S23 (E11.R3): pure helpers for quiet hours, weekly cap and save status.
export const MIN_WEEKLY_CAP = 0;
export const MAX_WEEKLY_CAP = 50;

export const defaultNotificationSettings = (): NotificationSettings => ({
  kinds: Object.fromEntries(notificationKinds.map(({ kind }) => [kind, true])) as Record<NotificationKind, boolean>,
  quietHours: { enabled: true, startHour: 22, endHour: 8 },
  weeklyCap: 14,
  smartSend: true,
});

export const shiftHour = (hour: number, delta: number): number => (((Math.trunc(hour) + delta) % 24) + 24) % 24;

export const shiftWeeklyCap = (cap: number, delta: number): number =>
  Math.max(MIN_WEEKLY_CAP, Math.min(MAX_WEEKLY_CAP, Math.trunc(cap) + delta));

export type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'failed'; error: ApiError };

export const afterSave = (r: ApiResult<NotificationSettings>): SaveState =>
  r.ok ? { kind: 'saved' } : { kind: 'failed', error: r.error };

export function saveStatusKey(s: SaveState): StringKey | null {
  if (s.kind === 'idle') return null;
  if (s.kind === 'saving') return 'keeper.saving';
  if (s.kind === 'saved') return 'notify.saved';
  return s.error.kind === 'offline' ? 'notify.offline' : 'notify.saveFailed';
}
