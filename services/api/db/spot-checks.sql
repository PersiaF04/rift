-- Spot-checks schema (E6.R4). Isolation: SERIALIZABLE / conditional UPDATE on status = 'pending'.
CREATE TABLE IF NOT EXISTS household_spot_check_config (
  household_id text PRIMARY KEY,
  sample_rate  double precision NOT NULL CHECK (sample_rate >= 0 AND sample_rate <= 1),
  updated_at   timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS spot_checks (
  id                     text PRIMARY KEY,
  household_id           text NOT NULL,
  proof_id               text NOT NULL UNIQUE,
  submitter_id           text NOT NULL,
  reviewer_id            text CHECK (reviewer_id IS NULL OR reviewer_id <> submitter_id),
  status                 text NOT NULL CHECK (status IN ('skipped', 'pending', 'confirmed', 'rejected')),
  note                   text,
  sample_idempotency_key text NOT NULL UNIQUE,
  decide_idempotency_key text UNIQUE,
  created_at             timestamptz NOT NULL,
  decided_at             timestamptz
);
