-- Append-only versioned consent records (E1.R5).
-- Composite PK enforces idempotency per (player, terms_version, privacy_version) without overwriting accepted_at.
CREATE TABLE IF NOT EXISTS consent_records (
  seq             bigserial NOT NULL,
  player_id       text NOT NULL,
  region          char(2) NOT NULL CHECK (region ~ '^[A-Z]{2}$'),
  terms_version   text NOT NULL CHECK (terms_version <> ''),
  privacy_version text NOT NULL CHECK (privacy_version <> ''),
  accepted_at     timestamptz NOT NULL,
  PRIMARY KEY (player_id, terms_version, privacy_version)
);
CREATE INDEX IF NOT EXISTS consent_records_latest_idx
  ON consent_records (player_id, accepted_at DESC, seq DESC);
