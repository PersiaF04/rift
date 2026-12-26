import type { Db } from '../db/ports.ts';
import { HttpError } from '../http/router.ts';

/** The app's `ProfileInput` (`apps/mobile/src/api/types.ts`): the profile without the derived rank. */
export type EnergyPattern = 'morning' | 'afternoon' | 'evening' | 'night';
export type ProfileInput = { handle: string; timezone: string; energyPattern: EnergyPattern };

const PATTERNS: ReadonlySet<string> = new Set(['morning', 'afternoon', 'evening', 'night']);
/** The app's `validateHandle` rule (`apps/mobile/src/profile/profile.ts`), after trimming and lower-casing. */
const HANDLE = /^[a-z][a-z0-9_-]{2,19}$/;

const isTimezone = (tz: string): boolean => {
  if (!tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
};

/** Validates a client body as the app does (trimmed, lower-cased handle; IANA timezone); else 422 `invalid_profile`. */
export function parseProfile(body: unknown): ProfileInput {
  const b = body as { handle?: unknown; timezone?: unknown; energyPattern?: unknown } | null;
  const handle = typeof b?.handle === 'string' ? b.handle.trim().toLowerCase() : '';
  const timezone = typeof b?.timezone === 'string' ? b.timezone.trim() : '';
  if (!HANDLE.test(handle) || !isTimezone(timezone) || typeof b?.energyPattern !== 'string' || !PATTERNS.has(b.energyPattern)) {
    throw new HttpError(422, 'invalid_profile', 'handle is 3-20 of a-z, 0-9, - or _ starting with a letter; timezone is IANA; energyPattern is morning, afternoon, evening or night');
  }
  return { handle, timezone, energyPattern: b.energyPattern as EnergyPattern };
}

export interface ProfileStore {
  /** The player's saved profile, or undefined before their first save. */
  get(playerId: string): Promise<ProfileInput | undefined>;
  /** Replaces the player's profile; the last save wins. */
  put(playerId: string, input: ProfileInput, at: number): Promise<ProfileInput>;
}

type ProfileRow = { handle: string; timezone: string; energy_pattern: EnergyPattern };
const fromRow = (r: ProfileRow): ProfileInput => ({ handle: r.handle, timezone: r.timezone, energyPattern: r.energy_pattern });

/** Postgres store on `player_profiles`: single-row reads and one upsert, so READ COMMITTED is enough. */
export function createPgProfileStore(db: Db): ProfileStore {
  return {
    async get(playerId) {
      const r = await db.query<ProfileRow>('SELECT handle, timezone, energy_pattern FROM player_profiles WHERE player_id = $1', [playerId]);
      return r.rows[0] && fromRow(r.rows[0]);
    },
    async put(playerId, { handle, timezone, energyPattern }, at) {
      const r = await db.query<ProfileRow>(
        `INSERT INTO player_profiles (player_id, handle, timezone, energy_pattern, updated_at) VALUES ($1, $2, $3, $4, to_timestamp($5::float8 / 1000))
         ON CONFLICT (player_id) DO UPDATE SET handle = EXCLUDED.handle, timezone = EXCLUDED.timezone,
           energy_pattern = EXCLUDED.energy_pattern, updated_at = EXCLUDED.updated_at
         RETURNING handle, timezone, energy_pattern`, [playerId, handle, timezone, energyPattern, at]);
      return fromRow(r.rows[0] as ProfileRow);
    },
  };
}
