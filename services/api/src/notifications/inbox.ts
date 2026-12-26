import type { Db } from '../db/ports.ts';
import type { NotificationKind } from './settings.ts';

/** The app's `InboxItem` (`apps/mobile/src/api/types.ts`); `target` is its `NotificationTarget`, whose kind is `kind`. */
export type InboxItem = {
  id: string; kind: NotificationKind; title: string; body: string; createdAt: string; read: boolean;
  target: { kind: NotificationKind } & Record<string, unknown>;
};
/** What a sender records: the item without its read state, at a unix-ms time. */
export type InboxEntry = Omit<InboxItem, 'createdAt' | 'read'> & { at: number };

/** The most items one read returns, newest first (the Inbox screen shows recent notices, not a full history). */
export const INBOX_LIMIT = 50;

export interface InboxStore {
  /** Records a sent notification once per id; a repeat id changes nothing. Returns whether it was new. */
  add(playerId: string, entry: InboxEntry): Promise<boolean>;
  /** The player's newest items, at most `limit` (default INBOX_LIMIT), newest first. */
  list(playerId: string, limit?: number): Promise<InboxItem[]>;
}

type Row = { id: string; kind: NotificationKind; title: string; body: string; target: InboxItem['target']; created_at: Date; read_at: Date | null };
const fromRow = (r: Row): InboxItem => ({
  id: r.id, kind: r.kind, title: r.title, body: r.body, createdAt: r.created_at.toISOString(), read: r.read_at !== null, target: r.target,
});

/** Postgres store on `notification_inbox`: one insert that skips a known id, and one indexed read, so READ COMMITTED is enough. */
export function createPgInbox(db: Db): InboxStore {
  return {
    async add(playerId, e) {
      const r = await db.query(
        `INSERT INTO notification_inbox (id, player_id, kind, title, body, target, created_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, to_timestamp($7::float8 / 1000)) ON CONFLICT (id) DO NOTHING`,
        [e.id, playerId, e.kind, e.title, e.body, JSON.stringify(e.target), e.at]);
      return r.rowCount === 1;
    },
    async list(playerId, limit = INBOX_LIMIT) {
      const r = await db.query<Row>(
        `SELECT id, kind, title, body, target, created_at, read_at FROM notification_inbox
         WHERE player_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`, [playerId, limit]);
      return r.rows.map(fromRow);
    },
  };
}
