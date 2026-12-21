-- Proof intake schema. Every race is closed by a unique constraint or conditional UPDATE.
CREATE TABLE IF NOT EXISTS nonces (
  value      text PRIMARY KEY,
  player_id  text NOT NULL,
  rift_id    text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
-- Consume: UPDATE nonces SET used_at = $now
--   WHERE value = $1 AND player_id = $2 AND rift_id = $3 AND used_at IS NULL AND expires_at > $now;
-- TTL cleanup job: DELETE FROM nonces WHERE expires_at <= $now;
CREATE INDEX IF NOT EXISTS nonces_expires_at_idx ON nonces (expires_at);
-- Per-player cap: in one tx, SELECT pg_advisory_xact_lock(hashtext($player)); then
--   SELECT count(*) FROM nonces WHERE player_id = $player AND used_at IS NULL AND expires_at > $now;
--   and INSERT only while count < cap.
CREATE INDEX IF NOT EXISTS nonces_player_active_idx ON nonces (player_id, expires_at) WHERE used_at IS NULL;

-- Intake (SERIALIZABLE tx): consume nonce, insert proof (unique per player+key), enqueue job & outbox.
CREATE TABLE IF NOT EXISTS proofs (
  id text PRIMARY KEY, player_id text NOT NULL, rift_id text NOT NULL, task_type text NOT NULL,
  effort smallint NOT NULL, idempotency_key text NOT NULL, before_ref text, after_ref text,
  on_device_score double precision, status text NOT NULL DEFAULT 'pending_verification',
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (player_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS jobs (
  id text PRIMARY KEY, proof_id text NOT NULL REFERENCES proofs(id), skip_device boolean NOT NULL DEFAULT false,
  run_after timestamptz NOT NULL DEFAULT now(), locked_until timestamptz, lease_token text,
  attempts int NOT NULL DEFAULT 0, acked_at timestamptz
);
CREATE TABLE IF NOT EXISTS outbox (
  pos bigserial PRIMARY KEY, topic text NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
