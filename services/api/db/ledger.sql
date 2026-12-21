-- Weekly Ledger storage and share links with expiry and revocation (E8.R2, E8.R3).
-- Uniqueness on (player_id, week_start) keeps weekly generation idempotent; ON DELETE CASCADE supports account deletion.
CREATE TABLE IF NOT EXISTS ledgers (
  id            text PRIMARY KEY,
  player_id     text NOT NULL,
  player_handle text NOT NULL,
  week_start    date NOT NULL,
  housemates    jsonb NOT NULL DEFAULT '[]'::jsonb,
  panels        jsonb NOT NULL,
  created_at    timestamptz NOT NULL,
  UNIQUE (player_id, week_start)
);

CREATE TABLE IF NOT EXISTS ledger_share_links (
  token      text PRIMARY KEY,
  ledger_id  text NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
  owner_id   text NOT NULL,
  privacy    jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL
);
-- Revoke atomically: UPDATE ledger_share_links SET revoked_at = $now
--   WHERE token = $1 AND owner_id = $2 AND revoked_at IS NULL;
