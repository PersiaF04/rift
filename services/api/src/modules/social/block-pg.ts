import type { Db, Isolation, Queryable } from '../../db/ports.ts';
import { createPgDuelStore } from './duel-store-pg.ts';
import { applyDuelEvent } from './duels.ts';

/**
 * Named isolation for a block (DDIA 8): READ COMMITTED plus `SELECT ... FOR UPDATE` on both `players` rows, in id
 * order, then on the pair's `friendships` row. `createPgDuelOpponents` takes the players rows `FOR KEY SHARE` before
 * it checks for a block, so a challenge and a block on the same pair, friends or housemates, run one after the other,
 * and a keyed route's READ COMMITTED transaction can host the block.
 */
export const BLOCK_ISOLATION: Isolation = 'READ COMMITTED';

export type BlockResult = { forfeited: string[] };

/** The duel store on the block's own connection, so the block and its forfeits commit or roll back together. */
const joined = (q: Queryable): Db => ({ query: (sql, params) => q.query(sql, params), tx: (fn) => fn(q) });

/**
 * `blockerId` blocks `blockedId` (E10.R5). In one transaction: the pair's players and friendship rows are locked
 * first (the lock protocol on `createPgDuelOpponents`), the block is inserted (a repeat is a no-op), and every active
 * duel between them is auto-forfeited by the blocker (§5), each under its duel row lock, so the blocked player wins it.
 * Pending challenges are not touched here: §5 forfeits only active duels, and a pending one lapses at its deadline.
 */
export function pgBlockPlayer(db: Db, blockerId: string, blockedId: string, now: () => number): Promise<BlockResult> {
  if (blockerId === blockedId) return Promise.reject(new Error('cannot block yourself'));
  const pair = [blockerId, blockedId].sort();
  return db.tx(async (q) => {
    await q.query('SELECT 1 FROM players WHERE id IN ($1, $2) ORDER BY id FOR UPDATE', pair);
    await q.query('SELECT 1 FROM friendships WHERE player_a = $1 AND player_b = $2 FOR UPDATE', pair);
    await q.query('INSERT INTO player_blocks (blocker_id, blocked_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [blockerId, blockedId, new Date(now())]);
    const { rows } = await q.query(
      `SELECT id FROM weekly_duels WHERE status = 'active'
        AND LEAST(challenger_id, opponent_id) = $1 AND GREATEST(challenger_id, opponent_id) = $2 ORDER BY id`, pair);
    const deps = { store: createPgDuelStore(joined(q)), now };
    const forfeited: string[] = [];
    for (const { id } of rows) {
      const res = await applyDuelEvent(deps, String(id), { type: 'block', by: blockerId });
      if (res.ok) forfeited.push(String(id));
    }
    return { forfeited };
  }, { isolation: BLOCK_ISOLATION });
}
