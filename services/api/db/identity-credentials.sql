-- Passkey credentials (#25, #517): the public key a player registered, and its signature counter.
-- The counter only moves forward, in one conditional UPDATE (READ COMMITTED; a concurrent assert waits on the row lock
-- and re-checks the WHERE against the committed count):
--   UPDATE passkey_credentials SET sign_count = $2
--   WHERE credential_id = $1 AND ($2 > sign_count OR (sign_count = 0 AND $2 = 0))
-- (0 then 0 is an authenticator that doesn't count). A hard-deleted player takes its credentials with it.
CREATE TABLE IF NOT EXISTS passkey_credentials (
  credential_id text PRIMARY KEY,
  player_id     text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  public_key    text NOT NULL,
  sign_count    bigint NOT NULL CHECK (sign_count >= 0)
);
CREATE INDEX IF NOT EXISTS passkey_credentials_player_idx ON passkey_credentials (player_id);
