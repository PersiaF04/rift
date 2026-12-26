import type { LedgerPanel } from './narration.ts';

export type Ledger = { id: string; playerId: string; weekId: string; panels: LedgerPanel[]; createdAt: string };

/** Port. SQL enforces UNIQUE (player_id, week_id) with ON CONFLICT DO UPDATE. */
export interface LedgerStore {
  save(ledger: Ledger): Promise<Ledger>;
  getById(id: string): Promise<Ledger | null>;
  getByPlayerWeek(playerId: string, weekId: string): Promise<Ledger | null>;
  /** The player's newest week (ISO week ids such as `2026-W51` sort by date), or null before their first. */
  latest(playerId: string): Promise<Ledger | null>;
  deleteByPlayer(playerId: string): Promise<number>;
}

export function createMemoryLedgerStore(): LedgerStore {
  const byId = new Map<string, Ledger>();
  const byWeek = new Map<string, string>();
  const keyOf = (playerId: string, weekId: string) => `${playerId}\0${weekId}`;
  return {
    async save(ledger) {
      const k = keyOf(ledger.playerId, ledger.weekId);
      const prevId = byWeek.get(k);
      if (prevId && prevId !== ledger.id) byId.delete(prevId);
      const copy = structuredClone(ledger);
      byId.set(copy.id, copy);
      byWeek.set(k, copy.id);
      return structuredClone(copy);
    },
    async getById(id) {
      const hit = byId.get(id);
      return hit ? structuredClone(hit) : null;
    },
    async getByPlayerWeek(playerId, weekId) {
      const id = byWeek.get(keyOf(playerId, weekId));
      return id ? this.getById(id) : null;
    },
    async latest(playerId) {
      const mine = [...byId.values()].filter((l) => l.playerId === playerId).sort((a, b) => (a.weekId < b.weekId ? 1 : -1));
      return mine[0] ? structuredClone(mine[0]) : null;
    },
    async deleteByPlayer(playerId) {
      let deleted = 0;
      for (const [id, ledger] of [...byId.entries()]) {
        if (ledger.playerId !== playerId) continue;
        byId.delete(id);
        byWeek.delete(keyOf(ledger.playerId, ledger.weekId));
        deleted += 1;
      }
      return deleted;
    },
  };
}
