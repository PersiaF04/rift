-- Progression schema (Rank Trials).
-- Isolation: startTrial and recordTrialProof run in SERIALIZABLE (or SELECT ... FOR UPDATE on player + open trial).
-- Every race is also closed by a unique constraint; outbox event inserts run in the same transaction.
CREATE TABLE IF NOT EXISTS rank_trials (
  id          text PRIMARY KEY,
  player_id   text NOT NULL,
  from_rank   text NOT NULL,
  target_rank text NOT NULL,
  status      text NOT NULL CHECK (status IN ('open', 'passed', 'expired')),
  start_key   text NOT NULL,
  started_at  timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL,
  passed_at   timestamptz,
  UNIQUE (player_id, start_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS rank_trials_one_open_per_player
  ON rank_trials (player_id) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS rank_trial_tasks (
  trial_id    text NOT NULL REFERENCES rank_trials(id) ON DELETE CASCADE,
  task_id     text NOT NULL,
  task_type   text NOT NULL,
  effort      smallint NOT NULL,
  proof_id    text,
  approved_at timestamptz,
  PRIMARY KEY (trial_id, task_id),
  UNIQUE (trial_id, proof_id)
);
