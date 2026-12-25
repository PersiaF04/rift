-- Accepted Rifts (#517). One start per player, Rift and UTC day: the primary key makes a re-accept a no-op that
-- returns the first start (INSERT ... ON CONFLICT DO NOTHING under READ COMMITTED; the constraint settles the race).
CREATE TABLE IF NOT EXISTS rift_starts (
  player_id  text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  rift_id    text NOT NULL,
  day        date NOT NULL,
  started_at timestamptz NOT NULL,
  PRIMARY KEY (player_id, rift_id, day)
);
