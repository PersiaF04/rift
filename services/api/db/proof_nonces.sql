-- Nonce TTL cleanup and per-player cap (#169). Sorts after proof.sql, which creates `nonces`.
-- TTL cleanup job: DELETE FROM nonces WHERE expires_at <= $now;
CREATE INDEX IF NOT EXISTS nonces_expires_at_idx ON nonces (expires_at);
-- Per-player cap (READ COMMITTED tx, after a per-player advisory xact lock): SELECT count(*) FROM nonces
--   WHERE player_id = $player AND used_at IS NULL AND expires_at > $now; INSERT only while count < cap.
CREATE INDEX IF NOT EXISTS nonces_player_active_idx ON nonces (player_id, expires_at) WHERE used_at IS NULL;
