import type { ChallengeKind } from '../../../../packages/contracts/src/index.ts';
import type { Queryable } from '../db/ports.ts';
import type { ChallengeStore } from './port.ts';

const at = (ms: number) => new Date(ms).toISOString();

/**
 * The passkey ChallengeStore on Postgres. `insert` fails on a repeated challenge (the primary key), as the memory store
 * does. `consume` marks the challenge used in the same statement that checks it is unused, unexpired and of the asked
 * kind, so two concurrent consumes of one challenge can't both win; a wrong kind or an expired challenge isn't burned.
 */
export function createPgChallengeStore(db: Queryable): ChallengeStore {
  return {
    async insert(challenge, rec) {
      await db.query(
        'INSERT INTO passkey_challenges (challenge, rp_id, kind, expires_at, used_at) VALUES ($1, $2, $3, $4, $5)',
        [challenge, rec.rpId, rec.kind, at(rec.expiresAt), rec.usedAt === null ? null : at(rec.usedAt)],
      );
    },
    async consume(challenge, kind, now) {
      const { rows } = await db.query<{ rp_id: string; kind: ChallengeKind; expires_at: Date }>(
        `UPDATE passkey_challenges SET used_at = $3
         WHERE challenge = $1 AND kind = $2 AND used_at IS NULL AND expires_at > $3
         RETURNING rp_id, kind, expires_at`,
        [challenge, kind, at(now)],
      );
      const r = rows[0];
      return r ? { challenge, rpId: r.rp_id, kind: r.kind, expiresAt: new Date(r.expires_at).toISOString() } : null;
    },
  };
}
