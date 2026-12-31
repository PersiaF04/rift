-- Data export requests (E14.R2, #80, #517): one row per POST /v1/privacy/export. The request and its
-- privacy.export_requested outbox event commit in one transaction; a worker builds the zip from the event.
CREATE TABLE IF NOT EXISTS data_exports (
  id           text PRIMARY KEY,
  player_id    text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status       text NOT NULL CHECK (status IN ('pending', 'ready')),
  requested_at timestamptz NOT NULL,
  expires_at   timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS data_exports_player_idx ON data_exports (player_id, requested_at);
