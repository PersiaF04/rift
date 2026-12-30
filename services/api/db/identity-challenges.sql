-- Passkey challenges (#25, #517): one row per WebAuthn challenge the server issued.
-- Single use without a stricter isolation level: consume is one conditional
--   UPDATE passkey_challenges SET used_at = $now
--   WHERE challenge = $1 AND kind = $2 AND used_at IS NULL AND expires_at > $now RETURNING ...
-- A concurrent consume waits on the row lock, re-checks `used_at IS NULL` after the first commits, and updates nothing.
-- TTL cleanup job: DELETE FROM passkey_challenges WHERE expires_at <= $now;
CREATE TABLE IF NOT EXISTS passkey_challenges (
  challenge  text PRIMARY KEY,
  rp_id      text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('register', 'assert')),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
CREATE INDEX IF NOT EXISTS passkey_challenges_expires_at_idx ON passkey_challenges (expires_at);
