import type { Queryable } from '../db/ports.ts';
import type { CredentialStore, StoredCredential } from './port.ts';

type CredentialRow = { credential_id: string; player_id: string; public_key: string; sign_count: string };

/**
 * The passkey CredentialStore on Postgres, answering as the memory store does. `save` refuses a credential id already
 * registered (the primary key decides a race). `advanceSignCount` checks and moves the counter in one statement, so a
 * replayed or concurrent assertion carrying the same count can't pass twice.
 */
export function createPgCredentialStore(db: Queryable): CredentialStore {
  return {
    async save(cred) {
      const r = await db.query(
        `INSERT INTO passkey_credentials (credential_id, player_id, public_key, sign_count) VALUES ($1, $2, $3, $4)
         ON CONFLICT (credential_id) DO NOTHING`,
        [cred.credentialId, cred.playerId, cred.publicKey, cred.signCount],
      );
      return (r.rowCount ?? 0) === 1;
    },
    async find(credentialId): Promise<StoredCredential | null> {
      const { rows } = await db.query<CredentialRow>(
        'SELECT credential_id, player_id, public_key, sign_count FROM passkey_credentials WHERE credential_id = $1', [credentialId]);
      const r = rows[0];
      return r ? { credentialId: r.credential_id, playerId: r.player_id, publicKey: r.public_key, signCount: Number(r.sign_count) } : null;
    },
    async advanceSignCount(credentialId, nextCount) {
      const r = await db.query(
        `UPDATE passkey_credentials SET sign_count = $2
         WHERE credential_id = $1 AND ($2 > sign_count OR (sign_count = 0 AND $2 = 0))`,
        [credentialId, nextCount],
      );
      return (r.rowCount ?? 0) === 1;
    },
  };
}
