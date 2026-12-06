-- The key row and the effect commit in one transaction (see src/idempotency.ts).
CREATE TABLE idempotency_keys (
  scope text NOT NULL,
  key text NOT NULL,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);
-- Append-only. One award per (player, source): a repeated grant hits the unique constraint.
CREATE TABLE xp_ledger (
  id bigserial PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES players(id),
  source_kind text NOT NULL,
  source_id text NOT NULL,
  proof_id uuid REFERENCES proofs(id),
  amount integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, source_kind, source_id)
);
