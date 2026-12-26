import type { Db } from '../db/ports.ts';
import { HttpError } from '../http/router.ts';
import type { QuietHours } from '../keeper/index.ts';

/** The app's `NotificationKind` and `NotificationSettings` (`apps/mobile/src/api/types.ts`). */
export const NOTIFICATION_KINDS = [
  'rota_turn', 'rift_waiting', 'proof_judged', 'appeal_outcome', 'rank_up', 'ledger_ready', 'duel_result', 'spot_check',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export type NotificationSettings = { quietHours: QuietHours; kinds: Record<NotificationKind, boolean>; weeklyCap: number; smartSend: boolean };

/** The app's weekly cap bounds (`apps/mobile/src/notifications/settings.ts`). */
export const MAX_WEEKLY_CAP = 50;

const allOn = (): Record<NotificationKind, boolean> => Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, true])) as Record<NotificationKind, boolean>;
/** Served until a player saves: the app's `defaultNotificationSettings`. */
export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  quietHours: { enabled: true, startHour: 22, endHour: 8 }, kinds: allOn(), weeklyCap: 14, smartSend: true,
};

const isHour = (h: unknown): h is number => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23;
const invalid = () => new HttpError(422, 'invalid_notification_settings',
  'quiet hours need enabled and whole hours 0-23; kinds a true or false for every kind; weeklyCap a whole number 0-50; smartSend a boolean');

type Body = { quietHours?: Partial<QuietHours>; kinds?: Record<string, unknown>; weeklyCap?: unknown; smartSend?: unknown } | null;
const quietOf = (q: Partial<QuietHours> | undefined): QuietHours | undefined =>
  q && typeof q.enabled === 'boolean' && isHour(q.startHour) && isHour(q.endHour) ? { enabled: q.enabled, startHour: q.startHour, endHour: q.endHour } : undefined;
const kindsOf = (k: Record<string, unknown> | undefined): Record<NotificationKind, boolean> | undefined =>
  k && typeof k === 'object' && NOTIFICATION_KINDS.every((kind) => typeof k[kind] === 'boolean')
    ? Object.fromEntries(NOTIFICATION_KINDS.map((kind) => [kind, k[kind]])) as Record<NotificationKind, boolean> : undefined;
const isCap = (c: unknown): c is number => Number.isInteger(c) && (c as number) >= 0 && (c as number) <= MAX_WEEKLY_CAP;

/** Validates a client body; anything but the app's exact shape (every kind present) is a 422 `invalid_notification_settings`. */
export function parseNotificationSettings(body: unknown): NotificationSettings {
  const b = body as Body;
  const quietHours = quietOf(b?.quietHours), kinds = kindsOf(b?.kinds);
  if (!quietHours || !kinds || !isCap(b?.weeklyCap) || typeof b.smartSend !== 'boolean') throw invalid();
  return { quietHours, kinds, weeklyCap: b.weeklyCap, smartSend: b.smartSend };
}

export interface NotificationSettingsStore {
  /** The player's saved settings, or undefined before their first save. */
  get(playerId: string): Promise<NotificationSettings | undefined>;
  /** Replaces the player's settings; the last save wins. */
  put(playerId: string, input: NotificationSettings, at: number): Promise<NotificationSettings>;
}

type Row = { quiet_on: boolean; quiet_start: number; quiet_end: number; kinds_off: string[]; weekly_cap: number; smart_send: boolean };
const fromRow = (r: Row): NotificationSettings => ({
  quietHours: { enabled: r.quiet_on, startHour: r.quiet_start, endHour: r.quiet_end },
  kinds: Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, !r.kinds_off.includes(k)])) as Record<NotificationKind, boolean>,
  weeklyCap: r.weekly_cap,
  smartSend: r.smart_send,
});
const COLUMNS = 'quiet_on, quiet_start, quiet_end, kinds_off, weekly_cap, smart_send';

/** Postgres store on `notification_settings`: single-row reads and one upsert, so READ COMMITTED is enough. */
export function createPgNotificationSettings(db: Db): NotificationSettingsStore {
  return {
    async get(playerId) {
      const r = await db.query<Row>(`SELECT ${COLUMNS} FROM notification_settings WHERE player_id = $1`, [playerId]);
      return r.rows[0] && fromRow(r.rows[0]);
    },
    async put(playerId, s, at) {
      const off = NOTIFICATION_KINDS.filter((k) => !s.kinds[k]);
      const r = await db.query<Row>(
        `INSERT INTO notification_settings (player_id, ${COLUMNS}, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, to_timestamp($8::float8 / 1000))
         ON CONFLICT (player_id) DO UPDATE SET quiet_on = EXCLUDED.quiet_on, quiet_start = EXCLUDED.quiet_start,
           quiet_end = EXCLUDED.quiet_end, kinds_off = EXCLUDED.kinds_off, weekly_cap = EXCLUDED.weekly_cap,
           smart_send = EXCLUDED.smart_send, updated_at = EXCLUDED.updated_at
         RETURNING ${COLUMNS}`,
        [playerId, s.quietHours.enabled, s.quietHours.startHour, s.quietHours.endHour, off, s.weeklyCap, s.smartSend, at]);
      return fromRow(r.rows[0] as Row);
    },
  };
}
