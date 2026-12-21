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

-- Award (SERIALIZABLE + SELECT ... FOR UPDATE on proofs): dedupe message_id, unique award per proof.
CREATE TABLE IF NOT EXISTS processed_messages (
  message_id text PRIMARY KEY, processed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS awards (
  proof_id text PRIMARY KEY REFERENCES proofs(id), player_id text NOT NULL, xp int NOT NULL,
  source text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS xp_ledger (
  id bigserial PRIMARY KEY, player_id text NOT NULL, proof_id text NOT NULL UNIQUE REFERENCES proofs(id),
  xp int NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);

-- Appeals: one per proof, idempotent by (player_id, idempotency_key).
CREATE TABLE IF NOT EXISTS appeals (
  id text PRIMARY KEY, proof_id text NOT NULL UNIQUE REFERENCES proofs(id), player_id text NOT NULL,
  idempotency_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (player_id, idempotency_key)
);
