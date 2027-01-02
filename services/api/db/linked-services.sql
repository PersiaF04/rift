-- Linked services (S19, #517): one row per service a player has started to link. No row means `disconnected`, so the
-- list always shows every service RIFT offers. `handle` is the public account name the service reports; no OAuth token
-- is stored here (connect and disconnect are later slices). One primary key per player and service, so a retried
-- connect updates its row instead of adding a second.
CREATE TABLE IF NOT EXISTS linked_services (
  player_id  text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  service_id text NOT NULL CHECK (service_id IN ('github', 'reading')),
  status     text NOT NULL CHECK (status IN ('connecting', 'connected', 'auth_failed', 'revoked')),
  handle     text CHECK (length(handle) BETWEEN 1 AND 100),
  note       text CHECK (length(note) BETWEEN 1 AND 280),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (player_id, service_id)
);
