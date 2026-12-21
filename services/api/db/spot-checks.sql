-- Household spot-checks schema (E6.R4).
-- Isolation: decide runs under SERIALIZABLE (or SELECT ... FOR UPDATE on spot_checks)
-- with UNIQUE (idempotency_key) in the same transaction so concurrent confirmations resolve once.
CREATE TABLE IF NOT EXISTS household_spot_check_config (
  household_id text PRIMARY KEY,
  sample_rate  double precision NOT NULL CHECK (sample_rate >= 0 AND sample_rate <= 1),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS spot_checks (
  id              text PRIMARY KEY,
  household_id    text NOT NULL,
  proof_id        text NOT NULL UNIQUE,
  proof_owner_id  text NOT NULL,
  checker_id      text NOT NULL CHECK (checker_id <> proof_owner_id),
  status          text NOT NULL CHECK (status IN ('pending', 'confirmed', 'questioned')),
  decided_by      text CHECK (decided_by IS NULL OR decided_by <> proof_owner_id),
  idempotency_key text UNIQUE,
  created_at      timestamptz NOT NULL,
  decided_at      timestamptz
);
