import type { Db, Queryable, Row } from '../db/ports.ts';
import type { AccountStore, AccountTx, ClaimReceipt, HouseholdOutcome, Player, PlayerStatus } from './store.ts';

const ms = (col: string) => `round(extract(epoch from ${col}) * 1000)::float8`;
const at = (v: number | null) => (v === null ? null : new Date(v).toISOString());

const PLAYER = `SELECT p.id, p.status, p.account_key, p.merged_into, p.xp, p.household_id,
  ${ms('p.created_at')} AS created_ms, ${ms('p.claimed_at')} AS claimed_ms,
  COALESCE((SELECT array_agg(f.id ORDER BY f.id) FROM proofs f WHERE f.player_id = p.id), '{}') AS proof_ids
  FROM players p`;

const toPlayer = (r: Row): Player => ({
  id: r.id as string, status: r.status as PlayerStatus, accountKey: (r.account_key as string | null) ?? null,
  mergedInto: (r.merged_into as string | null) ?? null, xp: Number(r.xp), proofIds: r.proof_ids as string[],
  householdId: (r.household_id as string | null) ?? null, createdAt: Number(r.created_ms),
  claimedAt: r.claimed_ms == null ? null : Number(r.claimed_ms),
});

const toClaim = (r: Row): ClaimReceipt => ({
  idempotencyKey: r.idempotency_key as string, anonPlayerId: r.anon_player_id as string, accountKey: r.account_key as string,
  targetPlayerId: r.target_player_id as string, mode: r.mode as ClaimReceipt['mode'], xpTransferred: Number(r.xp_transferred),
  proofsTransferred: Number(r.proofs_transferred), householdOutcome: r.household_outcome as HouseholdOutcome,
  claimedAt: Number(r.claimed_ms),
});

function accountTx(q: Queryable): AccountTx {
  const one = async (sql: string, v: unknown) => (await q.query(`${PLAYER} WHERE ${sql} FOR UPDATE OF p`, [v])).rows[0];
  return {
    async getPlayer(id) { const r = await one('p.id = $1', id); return r ? toPlayer(r) : null; },
    async findByAccountKey(key) { const r = await one('p.account_key = $1', key); return r ? toPlayer(r) : null; },
    async savePlayer(p) {
      await q.query(
        `INSERT INTO players (id, status, account_key, merged_into, xp, household_id, created_at, claimed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET status = $2, account_key = $3, merged_into = $4, xp = $5, household_id = $6, claimed_at = $8`,
        [p.id, p.status, p.accountKey, p.mergedInto, p.xp, p.householdId, at(p.createdAt), at(p.claimedAt)],
      );
      // A merge hands the anonymous player's proofs to the owner; the proofs row is the source of truth. A moved
      // proof whose client key the owner already used keeps both proofs: its key gets the old owner's id appended.
      if (p.proofIds.length) {
        await q.query(
          `UPDATE proofs f SET player_id = $1, idempotency_key = CASE WHEN EXISTS (
             SELECT 1 FROM proofs o WHERE o.player_id = $1 AND o.idempotency_key = f.idempotency_key
           ) THEN f.idempotency_key || ':merged:' || f.player_id ELSE f.idempotency_key END
           WHERE f.id = ANY($2) AND f.player_id <> $1`,
          [p.id, p.proofIds],
        );
        // Each moved proof's XP grant moves with it: XP is the `xp_grants` ledger (`createPgProgressReader`), so a
        // grant left on the merged player would drop the anonymous play from the owner's XP, stats and rank trials.
        await q.query('UPDATE xp_grants SET player_id = $1 WHERE proof_id = ANY($2) AND player_id <> $1', [p.id, p.proofIds]);
      }
    },
    async getClaim(key) {
      const r = await q.query(`SELECT *, ${ms('claimed_at')} AS claimed_ms FROM account_claims WHERE idempotency_key = $1`, [key]);
      return r.rows[0] ? toClaim(r.rows[0]) : null;
    },
    async saveClaim(c) {
      await q.query(
        `INSERT INTO account_claims (idempotency_key, anon_player_id, account_key, target_player_id, mode, xp_transferred,
           proofs_transferred, household_outcome, claimed_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [c.idempotencyKey, c.anonPlayerId, c.accountKey, c.targetPlayerId, c.mode, c.xpTransferred,
          c.proofsTransferred, c.householdOutcome, at(c.claimedAt)],
      );
    },
  };
}

/** Postgres AccountStore over `players`, `account_claims`, `proofs` and `xp_grants` (services/api/db/accounts.sql). Retries SSI conflicts via Db.tx. */
export function createPgAccountStore(db: Db): AccountStore {
  return { tx: (fn, opts) => db.tx((q) => fn(accountTx(q)), opts) };
}
