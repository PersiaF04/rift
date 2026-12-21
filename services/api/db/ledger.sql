-- Weekly Ledger storage schema (E8.R2). One Ledger per (player_id, week_id).
CREATE TABLE IF NOT EXISTS ledgers (
  id         text PRIMARY KEY,
  player_id  text NOT NULL,
  week_id    text NOT NULL,
  panels     jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, week_id)
);
