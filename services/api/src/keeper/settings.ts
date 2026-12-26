import type { Db } from '../db/ports.ts';
import { HttpError } from '../http/router.ts';

/** The app's `KeeperSettings` (`apps/mobile/src/api/types.ts`); `updatedAt` is ISO-8601. */
export type KeeperTone = 'strict' | 'encouraging';
export type QuietHours = { enabled: boolean; startHour: number; endHour: number };
export type KeeperSettingsInput = { tone: KeeperTone; quietHours: QuietHours };
export type KeeperSettings = KeeperSettingsInput & { updatedAt: string };

const TONES: ReadonlySet<string> = new Set(['strict', 'encouraging']);
/** Served until a player saves: the documented default tone (`docs/keeper-voice.md`), the app's default quiet hours. */
export const DEFAULT_KEEPER_SETTINGS: KeeperSettingsInput = { tone: 'strict', quietHours: { enabled: true, startHour: 22, endHour: 8 } };

const isHour = (h: unknown): h is number => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23;

/** Validates a client body; anything but the exact shape is a 422 `invalid_keeper_settings`. */
export function parseKeeperSettings(body: unknown): KeeperSettingsInput {
  const b = body as { tone?: unknown; quietHours?: { enabled?: unknown; startHour?: unknown; endHour?: unknown } } | null;
  const q = b?.quietHours;
  if (typeof b?.tone !== 'string' || !TONES.has(b.tone) || !q || typeof q.enabled !== 'boolean' || !isHour(q.startHour) || !isHour(q.endHour)) {
    throw new HttpError(422, 'invalid_keeper_settings', 'tone must be strict or encouraging; quiet hours need enabled and whole hours 0-23');
  }
  return { tone: b.tone as KeeperTone, quietHours: { enabled: q.enabled, startHour: q.startHour, endHour: q.endHour } };
}

export interface KeeperSettingsStore {
  /** The player's saved settings, or undefined before their first save. */
  get(playerId: string): Promise<KeeperSettings | undefined>;
  /** Replaces the player's settings; the last save wins. */
  put(playerId: string, input: KeeperSettingsInput, at: number): Promise<KeeperSettings>;
}

type SettingsRow = { tone: KeeperTone; quiet_on: boolean; quiet_start: number; quiet_end: number; updated_at: Date };
const fromRow = (r: SettingsRow): KeeperSettings => ({
  tone: r.tone, quietHours: { enabled: r.quiet_on, startHour: r.quiet_start, endHour: r.quiet_end }, updatedAt: r.updated_at.toISOString(),
});
const COLUMNS = 'tone, quiet_on, quiet_start, quiet_end, updated_at';

/** Postgres store on `keeper_settings`: single-row reads and one upsert, so READ COMMITTED is enough. */
export function createPgKeeperSettings(db: Db): KeeperSettingsStore {
  return {
    async get(playerId) {
      const r = await db.query<SettingsRow>(`SELECT ${COLUMNS} FROM keeper_settings WHERE player_id = $1`, [playerId]);
      return r.rows[0] && fromRow(r.rows[0]);
    },
    async put(playerId, { tone, quietHours: q }, at) {
      const r = await db.query<SettingsRow>(
        `INSERT INTO keeper_settings (player_id, ${COLUMNS}) VALUES ($1, $2, $3, $4, $5, to_timestamp($6::float8 / 1000))
         ON CONFLICT (player_id) DO UPDATE SET tone = EXCLUDED.tone, quiet_on = EXCLUDED.quiet_on,
           quiet_start = EXCLUDED.quiet_start, quiet_end = EXCLUDED.quiet_end, updated_at = EXCLUDED.updated_at
         RETURNING ${COLUMNS}`, [playerId, tone, q.enabled, q.startHour, q.endHour, at]);
      return fromRow(r.rows[0] as SettingsRow);
    },
  };
}
