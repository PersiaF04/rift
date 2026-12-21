-- Social safety schema (E10.R5): blocks, mutes and the moderation report queue.
CREATE TABLE IF NOT EXISTS player_blocks (
  blocker_id text NOT NULL, blocked_id text NOT NULL, created_at timestamptz NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id), CHECK (blocker_id <> blocked_id)
);
CREATE TABLE IF NOT EXISTS player_mutes (
  muter_id text NOT NULL, muted_id text NOT NULL, created_at timestamptz NOT NULL,
  PRIMARY KEY (muter_id, muted_id), CHECK (muter_id <> muted_id)
);
CREATE TABLE IF NOT EXISTS moderation_reports (
  id              text PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE,
  reporter_id     text NOT NULL,
  target_id       text NOT NULL,
  reason          text NOT NULL,
  target_kind     text NOT NULL,
  target_ref      text,
  status          text NOT NULL DEFAULT 'queued',
  created_at      timestamptz NOT NULL,
  CHECK (reporter_id <> target_id)
);
