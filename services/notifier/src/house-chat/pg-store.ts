// Postgres-backed house-chat store (E6.R6, #204): household chat links, opt-in and
// delivery dedupe. Schema: services/api/db/house-chat.sql. Takes a query port so the
// worker injects its pool and this module never imports `pg` itself.
import type { ChatChannel, HouseChatLink, HouseChatStore } from './dispatcher.ts';

type Row = Record<string, unknown>;
export type HouseChatQueryable = { query<R extends Row = Row>(sql: string, params?: unknown[]): Promise<{ rows: R[] }> };
export type LinkChatInput = { householdId: string; channel: ChatChannel; chatId: string; linkedBy: string; isTestChat?: boolean };
export type LinkChatResult = { ok: true; link: HouseChatLink } | { ok: false; reason: 'chat_linked_elsewhere' | 'invalid_chat' };

export type PgHouseChatStore = HouseChatStore & {
  link(input: LinkChatInput): Promise<LinkChatResult>;
  unlink(householdId: string): Promise<boolean>;
  setOptIn(householdId: string, chatOptIn: boolean): Promise<HouseChatLink | null>;
};

const CHANNELS: ReadonlySet<string> = new Set(['telegram', 'whatsapp']);
const COLUMNS = 'household_id, channel, chat_id, chat_opt_in, is_test_chat';
const UNIQUE_VIOLATION = '23505';
const toLink = (r: Row): HouseChatLink => ({
  householdId: String(r.household_id), channel: r.channel as ChatChannel, chatId: String(r.chat_id),
  chatOptIn: r.chat_opt_in === true, isTestChat: r.is_test_chat === true,
});

// Single-statement upsert under READ COMMITTED; the PK and UNIQUE (channel, chat_id)
// arbitrate races. Relinking to a different chat resets opt-in, so a new chat must be
// opted in again; relinking the same chat keeps it.
const LINK_SQL = `INSERT INTO house_chat_links (household_id, channel, chat_id, chat_opt_in, is_test_chat, linked_by)
  VALUES ($1, $2, $3, false, $4, $5)
  ON CONFLICT (household_id) DO UPDATE SET
    chat_opt_in = (house_chat_links.channel = EXCLUDED.channel AND house_chat_links.chat_id = EXCLUDED.chat_id
      AND house_chat_links.chat_opt_in),
    channel = EXCLUDED.channel, chat_id = EXCLUDED.chat_id, is_test_chat = EXCLUDED.is_test_chat,
    linked_by = EXCLUDED.linked_by, linked_at = now()
  RETURNING ${COLUMNS}`;

export function createPgHouseChatStore(db: HouseChatQueryable): PgHouseChatStore {
  return {
    async getLink(householdId) {
      const { rows } = await db.query(`SELECT ${COLUMNS} FROM house_chat_links WHERE household_id = $1`, [householdId]);
      return rows[0] ? toLink(rows[0]) : null;
    },
    async hasDelivered(eventPos) {
      const { rows } = await db.query('SELECT 1 FROM house_chat_deliveries WHERE event_pos = $1', [eventPos]);
      return rows.length > 0;
    },
    async recordDelivery(eventPos, householdId) {
      await db.query(
        'INSERT INTO house_chat_deliveries (event_pos, household_id) VALUES ($1, $2) ON CONFLICT (event_pos) DO NOTHING',
        [eventPos, householdId],
      );
    },
    async link({ householdId, channel, chatId, linkedBy, isTestChat = true }) {
      const chat = chatId.trim();
      if (!CHANNELS.has(channel) || chat.length === 0 || chat.length > 128) return { ok: false, reason: 'invalid_chat' };
      try {
        const { rows } = await db.query(LINK_SQL, [householdId, channel, chat, isTestChat, linkedBy]);
        const row = rows[0];
        if (!row) throw new Error('house_chat_links upsert returned no row');
        return { ok: true, link: toLink(row) };
      } catch (err) {
        if ((err as { code?: string }).code === UNIQUE_VIOLATION) return { ok: false, reason: 'chat_linked_elsewhere' };
        throw err;
      }
    },
    async unlink(householdId) {
      const { rows } = await db.query('DELETE FROM house_chat_links WHERE household_id = $1 RETURNING household_id', [householdId]);
      return rows.length > 0;
    },
    async setOptIn(householdId, chatOptIn) {
      const { rows } = await db.query(
        `UPDATE house_chat_links SET chat_opt_in = $2 WHERE household_id = $1 RETURNING ${COLUMNS}`,
        [householdId, chatOptIn],
      );
      return rows[0] ? toLink(rows[0]) : null;
    },
  };
}
