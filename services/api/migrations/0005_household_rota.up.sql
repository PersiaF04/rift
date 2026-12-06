ALTER TABLE households ADD COLUMN closed_at timestamptz;

-- Bearer secret: only the SHA-256 of the token is stored.
CREATE TABLE invites (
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

-- One generated week per household; generation is idempotent on this key.
CREATE TABLE rota_weeks (
  id uuid PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  week_start date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (household_id, week_start)
);
-- status: assigned (has an owner), open (in the pool, claimable), done.
CREATE TABLE rota_slots (
  id uuid PRIMARY KEY,
  week_id uuid NOT NULL REFERENCES rota_weeks(id),
  chore_id text NOT NULL,
  effort integer NOT NULL CHECK (effort > 0),
  owner_id uuid REFERENCES players(id),
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'open', 'done')),
  UNIQUE (week_id, chore_id),
  CHECK ((status = 'open') = (owner_id IS NULL))
);
-- Claim history is kept; only one active (unreleased) claim per slot.
CREATE TABLE claims (
  id uuid PRIMARY KEY,
  slot_id uuid NOT NULL REFERENCES rota_slots(id),
  player_id uuid NOT NULL REFERENCES players(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE UNIQUE INDEX claims_one_active ON claims (slot_id) WHERE released_at IS NULL;

CREATE TABLE swaps (
  id uuid PRIMARY KEY,
  slot_a uuid NOT NULL REFERENCES rota_slots(id),
  slot_b uuid NOT NULL REFERENCES rota_slots(id),
  proposer_id uuid NOT NULL REFERENCES players(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (slot_a <> slot_b)
);

-- Records only; judging and appeals belong to the proof issue. proof_id has no FK until proofs attach to slots.
CREATE TABLE confirmations (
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
-- One decisive (confirmed) record per proof: "already confirmed by someone".
CREATE UNIQUE INDEX confirmations_one_decisive ON confirmations (proof_id) WHERE outcome = 'confirmed';
