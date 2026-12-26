import type { Db } from '../db/ports.ts';
import type { ShareLinkRecord, ShareLinkStore, ShareVisibility } from './share.ts';

type LinkRow = {
  token: string; ledger_id: string; player_id: string; visibility: ShareVisibility; hide_images: boolean; hide_household: boolean;
  expires_at: Date; revoked_at: Date | null; created_at: Date;
};
const fromRow = (r: LinkRow): ShareLinkRecord => ({
  token: r.token, ledgerId: r.ledger_id, playerId: r.player_id,
  privacy: { visibility: r.visibility, hideImages: r.hide_images, hideHousehold: r.hide_household },
  expiresAt: r.expires_at.getTime(), revokedAt: r.revoked_at?.getTime() ?? null, createdAt: r.created_at.getTime(),
});
const COLUMNS = 'token, ledger_id, player_id, visibility, hide_images, hide_household, expires_at, revoked_at, created_at';
const ts = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/**
 * Postgres store on `ledger_share_links` (`db/ledger.sql`). Each call is one statement, so READ COMMITTED is enough:
 * the primary key refuses a second link with the same token, and revoke is the port's single conditional UPDATE,
 * so of two racing revokes exactly one reports true.
 */
export function createPgShareLinkStore(db: Db): ShareLinkStore {
  return {
    async insert(rec) {
      await db.query(`INSERT INTO ledger_share_links (${COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [
        rec.token, rec.ledgerId, rec.playerId, rec.privacy.visibility, rec.privacy.hideImages, rec.privacy.hideHousehold,
        ts(rec.expiresAt), ts(rec.revokedAt), ts(rec.createdAt)]);
    },
    async get(token) {
      const r = await db.query<LinkRow>(`SELECT ${COLUMNS} FROM ledger_share_links WHERE token = $1`, [token]);
      return r.rows[0] ? fromRow(r.rows[0]) : null;
    },
    async revoke(token, playerId, now) {
      const r = await db.query(
        'UPDATE ledger_share_links SET revoked_at = $3 WHERE token = $1 AND player_id = $2 AND revoked_at IS NULL', [token, playerId, ts(now)]);
      return (r.rowCount ?? 0) === 1;
    },
  };
}
