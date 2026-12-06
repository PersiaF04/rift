CREATE TABLE players (
  id uuid PRIMARY KEY,
  handle text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE households (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE members (
  household_id uuid NOT NULL REFERENCES households(id),
  player_id uuid NOT NULL REFERENCES players(id),
  role text NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, player_id)
);
CREATE TABLE rotas (
  id uuid PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- One quest row per rota slot; the unique constraint plus claimed_by is the rota claim.
CREATE TABLE quests (
  id uuid PRIMARY KEY,
  rota_id uuid NOT NULL REFERENCES rotas(id),
  slot text NOT NULL,
  title text NOT NULL,
  claimed_by uuid REFERENCES players(id),
  claimed_at timestamptz,
  UNIQUE (rota_id, slot)
);
CREATE TABLE proofs (
  id uuid PRIMARY KEY,
  quest_id uuid NOT NULL REFERENCES quests(id),
  player_id uuid NOT NULL REFERENCES players(id),
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quest_id, player_id)
);
