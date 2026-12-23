-- Async co-op Rift schema (E10.R3).
-- Isolation: SERIALIZABLE (or SELECT ... FOR UPDATE on coop_rifts) closes contribute/settle races.
CREATE TABLE IF NOT EXISTS coop_rifts (
  id           text PRIMARY KEY,
  household_id text NOT NULL,
  title        text NOT NULL,
  total_xp     integer NOT NULL CHECK (total_xp > 0),
  status       text NOT NULL CHECK (status IN ('open', 'settled')),
  created_at   timestamptz NOT NULL,
  settled_at   timestamptz
);

CREATE TABLE IF NOT EXISTS coop_contributions (
  rift_id         text NOT NULL REFERENCES coop_rifts(id),
  idempotency_key text NOT NULL,
  player_id       text NOT NULL,
  units           integer NOT NULL CHECK (units > 0),
  created_at      timestamptz NOT NULL,
  PRIMARY KEY (rift_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS coop_shares (
  rift_id       text NOT NULL REFERENCES coop_rifts(id),
  player_id     text NOT NULL,
  units         integer NOT NULL CHECK (units > 0),
  share_percent integer NOT NULL CHECK (share_percent BETWEEN 0 AND 100),
  xp            integer NOT NULL CHECK (xp >= 0),
  PRIMARY KEY (rift_id, player_id)
);
