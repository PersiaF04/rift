-- Appeals schema (E3.R5): one appeal per rejected proof, idempotent raise, atomic overturn XP.
-- Decide runs in SERIALIZABLE (or SELECT ... FOR UPDATE on appeals WHERE status = 'open')
-- with appeal_xp_awards PK(appeal_id) and UNIQUE(proof_id) in the same tx; AI council runs outside tx.
CREATE TABLE IF NOT EXISTS appeals (
  appeal_id text PRIMARY KEY, proof_id text NOT NULL UNIQUE, player_id text NOT NULL,
  idempotency_key text NOT NULL UNIQUE, route text NOT NULL CHECK (route IN ('housemate','council')),
  household_id text, task_type text NOT NULL, effort smallint NOT NULL CHECK (effort IN (1,2,3)),
  status text NOT NULL CHECK (status IN ('open','upheld','overturned')), created_at timestamptz NOT NULL,
  decided_at timestamptz, decided_by text, decider_kind text CHECK (decider_kind IN ('housemate','council')),
  reason text, xp_awarded integer NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0)
);
CREATE TABLE IF NOT EXISTS appeal_xp_awards (
  appeal_id text PRIMARY KEY REFERENCES appeals(appeal_id), proof_id text NOT NULL UNIQUE,
  player_id text NOT NULL, xp integer NOT NULL CHECK (xp > 0), awarded_at timestamptz NOT NULL
);
