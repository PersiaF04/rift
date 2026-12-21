-- Disputes & append-only dispute log schema (E6.R5).
-- Isolation: SERIALIZABLE / SELECT ... FOR UPDATE on disputes during vote and lead resolution.
CREATE TABLE IF NOT EXISTS disputes (
  id               text PRIMARY KEY,
  household_id     text NOT NULL,
  proof_id         text NOT NULL,
  spot_check_id    text,
  raised_by        text NOT NULL,
  reason           text NOT NULL,
  status           text NOT NULL CHECK (status IN ('open', 'upheld', 'overturned')),
  resolved_by_mode text CHECK (resolved_by_mode IN ('vote', 'lead')),
  resolved_by      text,
  idempotency_key  text NOT NULL UNIQUE,
  created_at       timestamptz NOT NULL,
  resolved_at      timestamptz
);

CREATE TABLE IF NOT EXISTS dispute_evidence (
  id              text PRIMARY KEY,
  dispute_id      text NOT NULL REFERENCES disputes(id),
  author_id       text NOT NULL,
  body            text NOT NULL,
  attachment_ref  text,
  idempotency_key text NOT NULL UNIQUE,
  created_at      timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS dispute_votes (
  dispute_id text NOT NULL REFERENCES disputes(id),
  voter_id   text NOT NULL,
  verdict    text NOT NULL CHECK (verdict IN ('upheld', 'overturned')),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (dispute_id, voter_id)
);

CREATE TABLE IF NOT EXISTS dispute_log (
  seq        bigserial PRIMARY KEY,
  dispute_id text NOT NULL REFERENCES disputes(id),
  event_type text NOT NULL CHECK (event_type IN ('raised', 'evidence_added', 'vote_cast', 'resolved')),
  actor_id   text NOT NULL,
  payload    jsonb NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE OR REPLACE FUNCTION forbid_dispute_log_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'dispute_log is append-only'; END; $$;
CREATE TRIGGER dispute_log_immutable BEFORE UPDATE OR DELETE ON dispute_log
  FOR EACH ROW EXECUTE FUNCTION forbid_dispute_log_mutation();
