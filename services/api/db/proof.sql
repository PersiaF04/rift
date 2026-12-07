-- Proof intake schema (slice 1: nonces). Later slices add proofs, jobs, outbox, awards.
-- Every race is closed by a unique constraint or a conditional UPDATE, never read-then-write.
CREATE TABLE IF NOT EXISTS nonces (
  value      text PRIMARY KEY,
  player_id  text NOT NULL,
  rift_id    text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
-- Consume: UPDATE nonces SET used_at = $now
--   WHERE value = $1 AND player_id = $2 AND rift_id = $3 AND used_at IS NULL AND expires_at > $now;
-- One row updated means the caller won.
