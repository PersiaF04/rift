import type { Db } from '../db/ports.ts';
import type { LedgerPanel } from './narration.ts';
import type { Ledger, LedgerStore } from './store.ts';

type LedgerRow = { id: string; player_id: string; week_id: string; panels: LedgerPanel[]; created_at: Date };
const fromRow = (r: LedgerRow): Ledger => ({ id: r.id, playerId: r.player_id, weekId: r.week_id, panels: r.panels, createdAt: r.created_at.toISOString() });
const COLUMNS = 'id, player_id, week_id, panels, created_at';

/**
 * Postgres store on `ledgers` (`db/ledger.sql`), with the memory store's semantics: one Ledger per (player, week),
 * and a save under a new id replaces that week's old one (its share links go with it, ON DELETE CASCADE).
 * The save is one transaction at READ COMMITTED: two racing saves for one week can't both land, because
 * UNIQUE (player_id, week_id) fails the second insert, so the caller retries rather than keeping two.
 */
export function createPgLedgerStore(db: Db): LedgerStore {
  const one = (r: { rows: LedgerRow[] }) => (r.rows[0] ? fromRow(r.rows[0]) : null);
  return {
    save: (ledger) => db.tx(async (tx) => {
      await tx.query('DELETE FROM ledgers WHERE player_id = $1 AND week_id = $2 AND id <> $3', [ledger.playerId, ledger.weekId, ledger.id]);
      const r = await tx.query<LedgerRow>(
        `INSERT INTO ledgers (${COLUMNS}) VALUES ($1, $2, $3, $4::jsonb, $5::timestamptz)
         ON CONFLICT (id) DO UPDATE SET panels = EXCLUDED.panels, created_at = EXCLUDED.created_at
         WHERE ledgers.player_id = EXCLUDED.player_id AND ledgers.week_id = EXCLUDED.week_id
         RETURNING ${COLUMNS}`,
        [ledger.id, ledger.playerId, ledger.weekId, JSON.stringify(ledger.panels), ledger.createdAt]);
      const saved = one(r);
      if (!saved) throw new Error(`ledger ${ledger.id} already belongs to another player or week`);
      return saved;
    }, { isolation: 'READ COMMITTED' }),
    getById: async (id) => one(await db.query<LedgerRow>(`SELECT ${COLUMNS} FROM ledgers WHERE id = $1`, [id])),
    getByPlayerWeek: async (playerId, weekId) =>
      one(await db.query<LedgerRow>(`SELECT ${COLUMNS} FROM ledgers WHERE player_id = $1 AND week_id = $2`, [playerId, weekId])),
    latest: async (playerId) =>
      one(await db.query<LedgerRow>(`SELECT ${COLUMNS} FROM ledgers WHERE player_id = $1 ORDER BY week_id COLLATE "C" DESC LIMIT 1`, [playerId])),
    deleteByPlayer: async (playerId) => (await db.query('DELETE FROM ledgers WHERE player_id = $1', [playerId])).rowCount ?? 0,
  };
}
