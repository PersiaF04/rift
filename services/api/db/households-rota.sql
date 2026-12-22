-- Households, invites, weekly rota, claims, swaps, confirmations and idempotency keys (#6).
-- Split out of households.sql (#365): applied migrations are immutable, see db/migrations.lock.json.
-- Player ids are text to match players(id) in accounts.sql, which sorts first.
CREATE TABLE IF NOT EXISTS idempotency_keys (
  scope text NOT NULL,
  key text NOT NULL,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);
CREATE TABLE IF NOT EXISTS households (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS members (
  household_id uuid NOT NULL REFERENCES households(id),
  player_id text NOT NULL REFERENCES players(id),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('lead', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, player_id)
);
-- Bearer secret: only the SHA-256 of the token is stored.
CREATE TABLE IF NOT EXISTS invites (
  id uuid PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  token_hash text NOT NULL UNIQUE,
  created_by text NOT NULL REFERENCES players(id),
  expires_at timestamptz NOT NULL,
  max_uses integer NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  uses integer NOT NULL DEFAULT 0,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (uses <= max_uses)
);
CREATE TABLE IF NOT EXISTS rota_weeks (
  id uuid PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  week_start date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (household_id, week_start)
);
CREATE TABLE IF NOT EXISTS rota_slots (
  id uuid PRIMARY KEY,
  week_id uuid NOT NULL REFERENCES rota_weeks(id),
  chore_id text NOT NULL,
  effort integer NOT NULL CHECK (effort > 0),
  owner_id text REFERENCES players(id),
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'open', 'done')),
  UNIQUE (week_id, chore_id),
  CHECK ((status = 'open') = (owner_id IS NULL))
);
CREATE TABLE IF NOT EXISTS claims (
  id uuid PRIMARY KEY,
  slot_id uuid NOT NULL REFERENCES rota_slots(id),
  player_id text NOT NULL REFERENCES players(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS claims_one_active ON claims (slot_id) WHERE released_at IS NULL;
CREATE TABLE IF NOT EXISTS swaps (
  id uuid PRIMARY KEY,
  slot_a uuid NOT NULL REFERENCES rota_slots(id),
  slot_b uuid NOT NULL REFERENCES rota_slots(id),
  proposer_id text NOT NULL REFERENCES players(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (slot_a <> slot_b)
);
-- Records only; judging and appeals belong to the proof issue.
CREATE TABLE IF NOT EXISTS confirmations (
  id uuid PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  slot_id uuid NOT NULL REFERENCES rota_slots(id),
  proof_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('spot_check', 'housemate_confirm')),
  confirmer_id text NOT NULL REFERENCES players(id),
  outcome text NOT NULL CHECK (outcome IN ('confirmed', 'questioned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (proof_id, confirmer_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS confirmations_one_decisive ON confirmations (proof_id) WHERE outcome = 'confirmed';
