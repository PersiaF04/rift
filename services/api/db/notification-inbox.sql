-- The push-mirror inbox (E11.R1, #517): one row per notification sent to a player, so the app's Inbox (S21) lists what
-- was pushed, newest first. `id` is the notification's message id: a redelivered message inserts nothing (ON CONFLICT
-- DO NOTHING), so a consumer that acks after its commit can retry safely. A row is unread until `read_at` is set.
CREATE TABLE IF NOT EXISTS notification_inbox (
  id         text PRIMARY KEY,
  player_id  text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('rota_turn', 'rift_waiting', 'proof_judged', 'appeal_outcome',
               'rank_up', 'ledger_ready', 'duel_result', 'spot_check')),
  title      text NOT NULL,
  body       text NOT NULL,
  target     jsonb NOT NULL CHECK (target ->> 'kind' = kind),
  created_at timestamptz NOT NULL,
  read_at    timestamptz
);
CREATE INDEX IF NOT EXISTS notification_inbox_newest ON notification_inbox (player_id, created_at DESC, id DESC);
