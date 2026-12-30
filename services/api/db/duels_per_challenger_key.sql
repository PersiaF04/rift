-- A duel's idempotency key is its challenger's own (the router scopes keys per caller), so it is unique per
-- challenger, not across every player: one player's key can never collide with another's duel.
ALTER TABLE weekly_duels DROP CONSTRAINT IF EXISTS weekly_duels_idempotency_key_key;
CREATE UNIQUE INDEX IF NOT EXISTS weekly_duels_challenger_key_idx ON weekly_duels (challenger_id, idempotency_key);
