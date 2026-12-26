-- Quests a player adds themselves (POST /v1/quests, #517). The unique key makes a retried add return the first
-- quest: INSERT ... ON CONFLICT DO NOTHING, then read the winner, both under READ COMMITTED.
CREATE TABLE IF NOT EXISTS custom_quests (
  id              text PRIMARY KEY,
  player_id       text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  title           text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  task_type       text NOT NULL CHECK (task_type IN ('chore', 'study', 'workout', 'reading', 'coding')),
  effort          smallint NOT NULL CHECK (effort BETWEEN 1 AND 3),
  proof_kind      text NOT NULL CHECK (proof_kind IN ('camera', 'linked_service', 'housemate', 'recall')),
  created_at      timestamptz NOT NULL,
  UNIQUE (player_id, idempotency_key)
);
