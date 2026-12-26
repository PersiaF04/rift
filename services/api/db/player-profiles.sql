-- The player's profile from the app's setup screen (E1.R6, #517): handle, timezone and energy pattern.
-- One row per player; a save is a single upsert (INSERT ... ON CONFLICT DO UPDATE under READ COMMITTED),
-- so there is no read-then-write race to settle. Rank is not stored here: it is derived from progression.
CREATE TABLE IF NOT EXISTS player_profiles (
  player_id      text PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  handle         text NOT NULL CHECK (handle ~ '^[a-z][a-z0-9_-]{2,19}$'),
  timezone       text NOT NULL CHECK (length(timezone) BETWEEN 1 AND 64),
  energy_pattern text NOT NULL CHECK (energy_pattern IN ('morning', 'afternoon', 'evening', 'night')),
  updated_at     timestamptz NOT NULL
);
