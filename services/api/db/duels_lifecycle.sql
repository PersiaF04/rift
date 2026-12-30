-- Duel lifecycle (docs/prd/social-rules.md §5): pending until the opponent accepts, then active, or a terminal
-- state. Transitions run under SERIALIZABLE with SELECT ... FOR UPDATE on the duel row (applyDuelEvent).
ALTER TABLE weekly_duels DROP CONSTRAINT IF EXISTS weekly_duels_status_check;
ALTER TABLE weekly_duels ADD CONSTRAINT weekly_duels_status_check
  CHECK (status IN ('pending', 'active', 'declined', 'cancelled', 'expired', 'settled', 'forfeited'));
ALTER TABLE weekly_duels
  ADD COLUMN IF NOT EXISTS created_at  timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS ended_at    timestamptz,
  ADD COLUMN IF NOT EXISTS winner_id   text;
