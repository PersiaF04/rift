-- Account deletion schema (E14.R2): 30-day hard delete + PII-free audit tombstones.
-- Schedule and hard-delete transactions run at SERIALIZABLE isolation (or SELECT ... FOR UPDATE SKIP LOCKED
-- for concurrent workers), writing outbox events in the same transaction.
CREATE TABLE IF NOT EXISTS account_deletions (
  player_id       text PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE,
  status          text NOT NULL CHECK (status IN ('pending', 'completed')),
  requested_at    timestamptz NOT NULL,
  hard_delete_at  timestamptz NOT NULL,
  completed_at    timestamptz
);
CREATE INDEX IF NOT EXISTS account_deletions_due_idx ON account_deletions (hard_delete_at) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS deletion_tombstones (
  id                    text PRIMARY KEY,
  player_id_hash        text NOT NULL UNIQUE,
  requested_at          timestamptz NOT NULL,
  hard_deleted_at       timestamptz NOT NULL,
  households_rebalanced integer NOT NULL CHECK (households_rebalanced >= 0),
  reassigned_slots      integer NOT NULL CHECK (reassigned_slots >= 0)
);
