-- Keeper tone and quiet hours per player (E7.R4, #517). One row per player; a save is a single upsert
-- (INSERT ... ON CONFLICT DO UPDATE under READ COMMITTED), so there is no read-then-write race to settle.
CREATE TABLE IF NOT EXISTS keeper_settings (
  player_id   text PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  tone        text NOT NULL CHECK (tone IN ('strict', 'encouraging')),
  quiet_on    boolean NOT NULL,
  quiet_start smallint NOT NULL CHECK (quiet_start BETWEEN 0 AND 23),
  quiet_end   smallint NOT NULL CHECK (quiet_end BETWEEN 0 AND 23),
  updated_at  timestamptz NOT NULL
);
