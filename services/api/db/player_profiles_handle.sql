-- One player per handle (#517): the friends module finds a player by handle (PlayerHandlePort.findByHandle),
-- which only means something if a handle names one player. Handles are stored lower-cased, so this is
-- case-insensitive. A save that would take another player's handle fails here and answers 409 handle_taken.
CREATE UNIQUE INDEX IF NOT EXISTS player_profiles_handle ON player_profiles (handle);
