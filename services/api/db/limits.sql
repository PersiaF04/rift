-- AI monthly cost ceiling schema (Postgres is the sole authority; Redis is never in the budget path).
-- Isolation level: READ COMMITTED with a guarded single-row UPDATE on ai_budget.
-- The row lock serialises one player-month only; no other player is blocked.
CREATE TABLE IF NOT EXISTS ai_budget (
  player_id     text    NOT NULL,
  month         text    NOT NULL, -- YYYY-MM (UTC)
  held_cents    integer NOT NULL DEFAULT 0 CHECK (held_cents >= 0),
  settled_cents integer NOT NULL DEFAULT 0 CHECK (settled_cents >= 0),
  PRIMARY KEY (player_id, month)
);

CREATE TABLE IF NOT EXISTS ai_reservation (
  reservation_id text    PRIMARY KEY, -- client action key + ':' + cost class
  player_id      text    NOT NULL,
  month          text    NOT NULL,
  cls            text    NOT NULL CHECK (cls IN ('judge', 'keeper', 'media')),
  est_cents      integer NOT NULL CHECK (est_cents >= 0), -- worst-case cap (input + output + retries)
  actual_cents   integer CHECK (actual_cents >= 0),
  overage_cents  integer NOT NULL DEFAULT 0 CHECK (overage_cents >= 0),
  state          text    NOT NULL CHECK (state IN ('held', 'settled', 'released')),
  job_id         text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
-- Reserve (wrapped in a SAVEPOINT inside the action transaction):
--   INSERT INTO ai_budget (player_id, month) VALUES ($1, $2) ON CONFLICT DO NOTHING;
--   SELECT 1 FROM ai_budget WHERE player_id = $1 AND month = $2 FOR UPDATE;
--   If ai_reservation already has $reservation_id: return the stored outcome, hold nothing more.
--   UPDATE ai_budget SET held_cents = held_cents + $est
--     WHERE player_id = $1 AND month = $2 AND held_cents + settled_cents + $est <= $ceiling RETURNING held_cents;
--   If 0 rows: over ceiling -> no ai_reservation row; write witness_confirmation + housemate task.
--   Else: INSERT INTO ai_reservation (...).
