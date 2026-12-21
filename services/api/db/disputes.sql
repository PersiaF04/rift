-- Household disputes and append-only dispute log (E6.R5).
-- Isolation: vote and lead-decision mutations run under SERIALIZABLE (or SELECT ... FOR UPDATE on disputes)
-- so concurrent resolution attempts settle at most once.
CREATE TABLE IF NOT EXISTS disputes (
  id              text PRIMARY KEY,
  household_id    text NOT NULL,
  proof_id        text NOT NULL,
  spot_check_id   text REFERENCES spot_checks(id),
  raised_by       text NOT NULL,
  reason          text NOT NULL,
  status          text NOT NULL CHECK (status IN ('open', 'upheld', 'overturned')),
  resolution_kind text CHECK (resolution_kind IN ('vote', 'lead')),
  resolved_by     text,
  idempotency_key text NOT NULL UNIQUE,
  created_at      timestamptz NOT NULL,
  resolved_at     timestamptz
);

CREATE TABLE IF NOT EXISTS dispute_votes (
  dispute_id text NOT NULL REFERENCES disputes(id),
  voter_id   text NOT NULL,
  vote       text NOT NULL CHECK (vote IN ('uphold', 'overturn')),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (dispute_id, voter_id)
);

CREATE TABLE IF NOT EXISTS dispute_log (
  dispute_id text NOT NULL REFERENCES disputes(id),
  seq        bigint NOT NULL CHECK (seq > 0),
  action     text NOT NULL CHECK (action IN ('raised', 'evidence_added', 'voted', 'resolved')),
  actor_id   text NOT NULL,
  detail     jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (dispute_id, seq)
);

CREATE OR REPLACE FUNCTION forbid_dispute_log_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'dispute_log is append-only'; END; $$;

CREATE TRIGGER dispute_log_immutable BEFORE UPDATE OR DELETE ON dispute_log
  FOR EACH ROW EXECUTE FUNCTION forbid_dispute_log_mutation();
