-- Anonymous players and account claim schema (E1.R4).
-- Claim runs in a single SERIALIZABLE transaction (DDIA 8, 13):
--   BEGIN ISOLATION LEVEL SERIALIZABLE;
--   1. Check account_claims by idempotency_key (UNIQUE prevents duplicate effects).
--   2. Bind anonymous player to account_key (UNIQUE prevents two players owning one account),
--      or merge into the existing owner:
--      - XP: additive (target.xp += anon.xp; anon.xp = 0).
--      - Proofs: reassigned to target (UPDATE proofs SET player_id = target WHERE player_id = anon).
--      - Household: transferred if target has none; target's household kept on conflict.
--      - Source player marked status = 'merged', merged_into = target.id.
--   3. Insert account_claims receipt in the same transaction.

CREATE TABLE IF NOT EXISTS players (
  id           text PRIMARY KEY,
  status       text NOT NULL CHECK (status IN ('anonymous', 'claimed', 'merged')),
  account_key  text UNIQUE,
  merged_into  text REFERENCES players(id),
  xp           integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
  household_id text,
  created_at   timestamptz NOT NULL,
  claimed_at   timestamptz
);

CREATE TABLE IF NOT EXISTS account_claims (
  idempotency_key   text PRIMARY KEY,
  anon_player_id    text NOT NULL REFERENCES players(id),
  account_key       text NOT NULL,
  target_player_id  text NOT NULL REFERENCES players(id),
  mode              text NOT NULL CHECK (mode IN ('claimed', 'merged')),
  xp_transferred    integer NOT NULL CHECK (xp_transferred >= 0),
  proofs_transferred integer NOT NULL CHECK (proofs_transferred >= 0),
  household_outcome text NOT NULL CHECK (household_outcome IN ('kept', 'transferred', 'conflict_kept_target')),
  claimed_at        timestamptz NOT NULL
);
