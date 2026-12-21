-- Async co-op Rifts with contribution shares (E10.R3).
-- Contributions run at SERIALIZABLE with SELECT ... FOR UPDATE on coop_rifts,
-- a UNIQUE idempotency_key per contribution, and an outbox insert on completion in the same tx.
CREATE TABLE IF NOT EXISTS coop_rifts (
  id text PRIMARY KEY, household_id text NOT NULL, title text NOT NULL,
  target_units integer NOT NULL CHECK (target_units > 0),
  total_xp integer NOT NULL CHECK (total_xp >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed')),
  idempotency_key text NOT NULL UNIQUE, completed_at timestamptz
);
CREATE TABLE IF NOT EXISTS coop_contributions (
  id text PRIMARY KEY, rift_id text NOT NULL REFERENCES coop_rifts(id),
  player_id text NOT NULL, units integer NOT NULL CHECK (units > 0),
  idempotency_key text NOT NULL UNIQUE, recorded_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS coop_shares (
  rift_id text NOT NULL REFERENCES coop_rifts(id), player_id text NOT NULL,
  units integer NOT NULL CHECK (units > 0),
  share_pct integer NOT NULL CHECK (share_pct >= 0 AND share_pct <= 100),
  xp_awarded integer NOT NULL CHECK (xp_awarded >= 0),
  PRIMARY KEY (rift_id, player_id)
);
