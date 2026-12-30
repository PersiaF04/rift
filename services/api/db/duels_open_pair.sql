-- social-rules §5: at most one pending or active duel per pair per ISO week. A declined, cancelled or expired
-- challenge frees the pair; the idempotency_key unique constraint still makes a retried create return its duel.
DROP INDEX IF EXISTS weekly_duels_pair_week_idx;
CREATE UNIQUE INDEX IF NOT EXISTS weekly_duels_open_pair_week_idx
  ON weekly_duels (week_key, LEAST(challenger_id, opponent_id), GREATEST(challenger_id, opponent_id))
  WHERE status IN ('pending', 'active');
