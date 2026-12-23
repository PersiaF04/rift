-- XP grant guard (#37): one grant per proof, whichever path pays it (verdict consumer or appeal overturn).
-- Writers insert with ON CONFLICT DO NOTHING inside a SERIALIZABLE tx; UNIQUE via PK(proof_id) is the backstop.
CREATE TABLE IF NOT EXISTS xp_grants (
  proof_id text PRIMARY KEY, player_id text NOT NULL, xp integer NOT NULL CHECK (xp > 0),
  source text NOT NULL CHECK (source IN ('verdict','appeal')), granted_at timestamptz NOT NULL
);
