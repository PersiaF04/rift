import type { Db } from '../../db/ports.ts';
import type { FriendLink, FriendLinkStore } from './friend-links.ts';

type LinkRow = { token: string; creator_id: string; expires_ms: number; used_ms: number | null; used_by: string | null };
const ms = (col: string) => `round(extract(epoch from ${col}) * 1000)::float8`;
const COLS = `token, creator_id, ${ms('expires_at')} AS expires_ms, ${ms('used_at')} AS used_ms, used_by`;
const fromRow = (r: LinkRow): FriendLink => ({
  token: r.token, creatorId: r.creator_id, expiresAt: Number(r.expires_ms), usedAt: r.used_ms === null ? null : Number(r.used_ms), usedBy: r.used_by,
});

/**
 * Postgres `FriendLinkStore` on `friend_links`. PK (token) refuses a repeated token; a consume is one conditional
 * UPDATE (unused and unexpired), so two redeemers racing for one link can't both win under READ COMMITTED: the
 * second re-checks `used_at IS NULL` on the updated row and matches nothing.
 */
export function createPgFriendLinkStore(db: Db): FriendLinkStore {
  return {
    async insertLink(link) {
      // to_timestamp(NULL) is NULL, so an unused link stores no used_at.
      await db.query(`INSERT INTO friend_links (token, creator_id, expires_at, used_at, used_by)
        VALUES ($1, $2, to_timestamp($3::float8 / 1000), to_timestamp($4::float8 / 1000), $5)`,
      [link.token, link.creatorId, link.expiresAt, link.usedAt, link.usedBy]);
    },
    async getLink(token) {
      const r = await db.query<LinkRow>(`SELECT ${COLS} FROM friend_links WHERE token = $1`, [token]);
      return r.rows[0] ? fromRow(r.rows[0]) : null;
    },
    async consumeLink(token, redeemerId, now) {
      const r = await db.query<LinkRow>(`UPDATE friend_links SET used_at = to_timestamp($3::float8 / 1000), used_by = $2
        WHERE token = $1 AND used_at IS NULL AND expires_at > to_timestamp($3::float8 / 1000) RETURNING ${COLS}`, [token, redeemerId, now]);
      return r.rows[0] ? fromRow(r.rows[0]) : null;
    },
  };
}
