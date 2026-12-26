import type { Db, Isolation, Queryable } from '../../db/ports.ts';
import { canonicalPair as pair } from './friends.ts';
import type { Friendship, FriendStore, PrivacyLevel } from './friends.ts';

type FriendRow = {
  player_a: string; player_b: string; status: Friendship['status']; requester_id: string; idempotency_key: string;
  privacy_a_to_b: PrivacyLevel; privacy_b_to_a: PrivacyLevel; created_at: Date;
};
const COLS = 'player_a, player_b, status, requester_id, idempotency_key, privacy_a_to_b, privacy_b_to_a, created_at';
const fromRow = (r: FriendRow): Friendship => ({
  playerA: r.player_a, playerB: r.player_b, status: r.status, requesterId: r.requester_id, idempotencyKey: r.idempotency_key,
  privacyAToB: r.privacy_a_to_b, privacyBToA: r.privacy_b_to_a, createdAt: r.created_at.toISOString(),
});
/** The privacy column an actor sets: their own view toward the other player. */
const sideOf = (f: { playerA: string }, actorId: string) => (actorId === f.playerA ? 'privacy_a_to_b' : 'privacy_b_to_a');
const one = async (q: Queryable, sql: string, params: unknown[]): Promise<Friendship | null> => {
  const r = await q.query<FriendRow>(sql, params);
  return r.rows[0] ? fromRow(r.rows[0]) : null;
};

/**
 * Postgres `FriendStore` on `friendships`, with `createMemoryFriendStore`'s semantics. Add and accept read the pair and
 * then write it, so each first takes a transaction-scoped advisory lock on the pair and runs at READ COMMITTED: reads
 * after the lock see every earlier commit for that pair, and a racing request for it waits. At READ COMMITTED the
 * store joins a keyed route's transaction (`inIdempotentTx` refuses SERIALIZABLE there), so a link redeem's consume
 * and its friendship commit together, and the lock is held until that transaction ends. PK (player_a, player_b) and
 * UNIQUE (idempotency_key) back that up: a key a racing insert for another pair took answers that pair's row.
 * The row keeps the first request's key: a mutual request's key isn't stored, so its replay re-applies the same merge
 * (accepted, the requester's own privacy) instead of finding the row by key.
 */
export const FRIEND_ISOLATION: Isolation = 'READ COMMITTED';
const lockPair = (q: Queryable, a: string, b: string) => q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`friendship:${pair(a, b).join(':')}`]);

export function createPgFriendStore(db: Db): FriendStore {
  const byPair = (q: Queryable, a: string, b: string, lock = '') => one(q, `SELECT ${COLS} FROM friendships WHERE player_a = $1 AND player_b = $2${lock}`, pair(a, b));
  return {
    getByIdempotencyKey: (key) => one(db, `SELECT ${COLS} FROM friendships WHERE idempotency_key = $1`, [key]),
    upsertFriendship: (rec) => db.tx(async (tx) => {
      await lockPair(tx, rec.playerA, rec.playerB);
      const byKey = () => one(tx, `SELECT ${COLS} FROM friendships WHERE idempotency_key = $1`, [rec.idempotencyKey]);
      const dup = await byKey();
      if (dup) return dup;
      const cur = await byPair(tx, rec.playerA, rec.playerB);
      if (!cur) {
        // No conflict target: under the pair lock only another pair's racing insert of this key can conflict.
        return (await one(tx, `INSERT INTO friendships (${COLS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING RETURNING ${COLS}`,
          [rec.playerA, rec.playerB, rec.status, rec.requesterId, rec.idempotencyKey, rec.privacyAToB, rec.privacyBToA, rec.createdAt]))
          ?? (await byKey()) as Friendship;
      }
      const accepted = cur.status === 'accepted' || rec.status === 'accepted' || cur.requesterId !== rec.requesterId;
      const level = rec.requesterId === rec.playerA ? rec.privacyAToB : rec.privacyBToA;
      return (await one(tx, `UPDATE friendships SET status = $3, ${sideOf(cur, rec.requesterId)} = $4
        WHERE player_a = $1 AND player_b = $2 RETURNING ${COLS}`, [cur.playerA, cur.playerB, accepted ? 'accepted' : 'pending', level])) as Friendship;
    }, { isolation: FRIEND_ISOLATION }),
    acceptFriendship: (a, b, accepterId, privacy) => db.tx(async (tx) => {
      await lockPair(tx, a, b);
      const cur = await byPair(tx, a, b);
      if (!cur || cur.status !== 'pending' || cur.requesterId === accepterId) return null;
      return one(tx, `UPDATE friendships SET status = 'accepted', ${sideOf(cur, accepterId)} = $3
        WHERE player_a = $1 AND player_b = $2 RETURNING ${COLS}`, [cur.playerA, cur.playerB, privacy]);
    }, { isolation: FRIEND_ISOLATION }),
    async updatePrivacy(ownerId, friendId, level) {
      const [a] = pair(ownerId, friendId);
      // One conditional UPDATE: no read-then-write, so READ COMMITTED is enough.
      return one(db, `UPDATE friendships SET ${sideOf({ playerA: a }, ownerId)} = $3
        WHERE player_a = $1 AND player_b = $2 AND status = 'accepted' RETURNING ${COLS}`, [...pair(ownerId, friendId), level]);
    },
    async listFriendships(playerId) {
      const r = await db.query<FriendRow>(`SELECT ${COLS} FROM friendships WHERE player_a = $1 OR player_b = $1 ORDER BY player_a, player_b`, [playerId]);
      return r.rows.map(fromRow);
    },
  };
}
