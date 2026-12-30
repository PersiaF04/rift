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
-- Duels settled before this migration take their end time and winner from duel_results (a tie keeps no winner).
UPDATE weekly_duels d SET ended_at = r.decided_at, winner_id = r.winner_id
  FROM duel_results r WHERE r.duel_id = d.id AND d.ended_at IS NULL;
