-- In-app problem reports (E18.R4, #517). Text only: a screenshot is redacted on the phone first, and this row keeps
-- just its reference. One insert per report; the router's Idempotency-Key row commits in the same transaction.
CREATE TABLE IF NOT EXISTS problem_reports (
  id             text PRIMARY KEY,
  player_id      text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  description    text NOT NULL CHECK (length(description) > 0),
  screen         text,
  screenshot_ref text,
  created_at     timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS problem_reports_player_idx ON problem_reports (player_id, created_at);
