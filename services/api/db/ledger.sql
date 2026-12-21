-- Weekly Ledger storage schema (E8.R2). One Ledger per (player_id, week_id).
CREATE TABLE IF NOT EXISTS ledgers (
  id         text PRIMARY KEY,
  player_id  text NOT NULL,
  week_id    text NOT NULL,
  panels     jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, week_id)
);

CREATE TABLE IF NOT EXISTS ledger_share_links (
  token          text PRIMARY KEY,
  ledger_id      text NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
  player_id      text NOT NULL,
  visibility     text NOT NULL CHECK (visibility IN ('public', 'unlisted')),
  hide_images    boolean NOT NULL DEFAULT false,
  hide_household boolean NOT NULL DEFAULT false,
  expires_at     timestamptz NOT NULL,
  revoked_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
-- Revoke: UPDATE ledger_share_links SET revoked_at = $now
--   WHERE token = $1 AND player_id = $2 AND revoked_at IS NULL;
