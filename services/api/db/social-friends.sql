-- Friends and per-friend privacy schema (E10.R1).
-- Add/accept run in SERIALIZABLE transactions (DDIA 8) with UNIQUE(idempotency_key) (DDIA 13).
CREATE TABLE IF NOT EXISTS friendships (
  player_a text NOT NULL, player_b text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'accepted')),
  requester_id text NOT NULL, idempotency_key text NOT NULL UNIQUE,
  privacy_a_to_b text NOT NULL DEFAULT 'summary' CHECK (privacy_a_to_b IN ('minimal', 'summary', 'full')),
  privacy_b_to_a text NOT NULL DEFAULT 'summary' CHECK (privacy_b_to_a IN ('minimal', 'summary', 'full')),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (player_a, player_b), CHECK (player_a < player_b)
);
CREATE TABLE IF NOT EXISTS friend_links (
  token text PRIMARY KEY, creator_id text NOT NULL,
  expires_at timestamptz NOT NULL, used_at timestamptz, used_by text
);
-- Single-use consume: UPDATE friend_links SET used_at = $now, used_by = $2
--   WHERE token = $1 AND used_at IS NULL AND expires_at > $now;
