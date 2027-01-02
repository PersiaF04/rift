import type { Db } from '../db/ports.ts';
import type { PlayerDataReader, PlayerRecords } from './export.ts';

// A section's rows as JSON: every column the player's rows hold except player_id (the export names the player once),
// oldest first. Columns keep their stored names, so the export reads like the tables in docs/data-inventory.md.
const rows = (table: string, order: string) =>
  `(SELECT coalesce(jsonb_agg(to_jsonb(t) - 'player_id' ORDER BY t.${order}), '[]') FROM ${table} t WHERE t.player_id = $1)`;

/**
 * Postgres `PlayerDataReader` for the data export (#80, #517): the player's own records, one section per
 * `DATA_INVENTORY_SECTIONS` entry. It is one read-only statement, so every section comes from the same snapshot
 * (a statement sees one snapshot even at READ COMMITTED) and it can run on a keyed route's connection, which
 * refuses a SERIALIZABLE or REPEATABLE READ transaction of its own. A player the server doesn't know reads as null.
 */
export function createPgPlayerData(db: Db): PlayerDataReader {
  return {
    async read(playerId): Promise<PlayerRecords | null> {
      const r = await db.query<{ section: PlayerRecords | null }>(
        `SELECT CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object(
           'account', jsonb_build_object(
             'player', jsonb_build_object('id', p.id, 'status', p.status, 'created_at', p.created_at, 'claimed_at', p.claimed_at),
             'profile', (SELECT to_jsonb(t) - 'player_id' FROM player_profiles t WHERE t.player_id = $1),
             'data_exports', ${rows('data_exports', 'requested_at')},
             'linked_services', ${rows('linked_services', 'service_id')}),
           'households', (SELECT coalesce(jsonb_agg(jsonb_build_object('household_id', h.id, 'name', h.name, 'role', m.role,
               'joined_at', m.joined_at, 'closed_at', h.closed_at) ORDER BY m.joined_at), '[]')
             FROM members m JOIN households h ON h.id = m.household_id WHERE m.player_id = $1),
           'quests', ${rows('custom_quests', 'created_at')},
           'proofs', ${rows('proofs', 'created_at')},
           'progression', jsonb_build_object('xp', p.xp, 'xp_grants', ${rows('xp_grants', 'granted_at')},
             'rank_trials', ${rows('rank_trials', 'started_at')}),
           'subscriptions', ${rows('subscriptions', 'last_event_at')}) END AS section
         FROM (SELECT $1::text AS want) w LEFT JOIN players p ON p.id = w.want`,
        [playerId]);
      return r.rows[0]?.section ?? null;
    },
  };
}
