-- Households, invites, weekly rota, claims, swaps, confirmations and idempotency keys.
CREATE TABLE IF NOT EXISTS players (
  id uuid PRIMARY KEY,
  handle text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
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
  player_id uuid NOT NULL REFERENCES players(id),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('lead', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, player_id)
);
-- Bearer secret: only the SHA-256 of the token is stored.
CREATE TABLE IF NOT EXISTS invites (
  id uuid PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  token_hash text NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES players(id),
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
  owner_id uuid REFERENCES players(id),
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'open', 'done')),
  UNIQUE (week_id, chore_id),
  CHECK ((status = 'open') = (owner_id IS NULL))
);
CREATE TABLE IF NOT EXISTS claims (
  id uuid PRIMARY KEY,
  slot_id uuid NOT NULL REFERENCES rota_slots(id),
  player_id uuid NOT NULL REFERENCES players(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS claims_one_active ON claims (slot_id) WHERE released_at IS NULL;
CREATE TABLE IF NOT EXISTS swaps (
  id uuid PRIMARY KEY,
  slot_a uuid NOT NULL REFERENCES rota_slots(id),
  slot_b uuid NOT NULL REFERENCES rota_slots(id),
  proposer_id uuid NOT NULL REFERENCES players(id),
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
  confirmer_id uuid NOT NULL REFERENCES players(id),
  outcome text NOT NULL CHECK (outcome IN ('confirmed', 'questioned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (proof_id, confirmer_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS confirmations_one_decisive ON confirmations (proof_id) WHERE outcome = 'confirmed';

-- Households: roles, single-household invites and leaving (E6.R1).
-- Isolation: leave/setRole use SERIALIZABLE or SELECT ... FOR UPDATE on household_members(household_id).
CREATE TABLE IF NOT EXISTS household_members (
  household_id text NOT NULL,
  player_id    text NOT NULL,
  role         text NOT NULL CHECK (role IN ('lead', 'member')),
  PRIMARY KEY (household_id, player_id)
);

CREATE TABLE IF NOT EXISTS household_invites (
  token        text PRIMARY KEY,
  household_id text NOT NULL,
  created_by   text NOT NULL,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz
);
-- joinByInvite: SELECT ... FOR UPDATE on household_invites(token), verify not revoked/expired, INSERT member.
-- leave: after verifying lead count > 1 (or role = 'member'), DELETE member and
-- UPDATE rota_turns SET assignee_id = NULL WHERE household_id = $1 AND assignee_id = $2 AND status = 'open';
