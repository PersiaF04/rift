import type { ApiError, ApiResult, IdempotencyKey } from '../api/types.ts';
import { NOTIFICATION_KINDS, type NotificationKind } from './deepLinks.ts';

// S23 (E11.R3): per-kind toggles, quiet hours, weekly cap and smart send time.
export const MIN_WEEKLY_CAP = 1;
export const MAX_WEEKLY_CAP = 21;

export type NotificationSettings = {
  kinds: Record<NotificationKind, boolean>;
  quietHours: { enabled: boolean; start: string; end: string };
  weeklyCap: number;
  smartSendTime: boolean;
};

export interface NotificationSettingsActions {
  saveSettings(settings: NotificationSettings, key: IdempotencyKey): Promise<ApiResult<NotificationSettings>>;
}

export const defaultNotificationSettings = (): NotificationSettings => ({
  kinds: Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, true])) as Record<NotificationKind, boolean>,
  quietHours: { enabled: true, start: '22:00', end: '08:00' },
  weeklyCap: 7,
  smartSendTime: true,
});

const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateNotificationSettings(s: NotificationSettings): string | null {
  if (s.quietHours.enabled) {
    if (!CLOCK_RE.test(s.quietHours.start) || !CLOCK_RE.test(s.quietHours.end)) {
      return 'Use 24-hour HH:MM times for quiet hours (for example 22:00 to 08:00).';
    }
    if (s.quietHours.start === s.quietHours.end) return 'Quiet hours start and end must differ.';
  }
  if (!Number.isInteger(s.weeklyCap) || s.weeklyCap < MIN_WEEKLY_CAP || s.weeklyCap > MAX_WEEKLY_CAP) {
    return `Weekly cap must be a whole number from ${MIN_WEEKLY_CAP} to ${MAX_WEEKLY_CAP}.`;
  }
  return null;
}

export type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'failed'; error: ApiError };

export const afterSave = (r: ApiResult<NotificationSettings>): SaveState =>
  r.ok ? { kind: 'saved' } : { kind: 'failed', error: r.error };

export function saveStatusNote(s: SaveState): string | null {
  if (s.kind === 'idle') return null;
  if (s.kind === 'saving') return 'Saving notification settings.';
  if (s.kind === 'saved') return 'Notification settings saved.';
  return s.error.kind === 'offline' ? "You're offline. Changes weren't saved." : "That didn't save. Try again.";
}
