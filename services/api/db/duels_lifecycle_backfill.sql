-- Duels settled before duels_lifecycle.sql take their end time and winner from duel_results (a tie keeps no winner).
-- Settlement writes both itself from now on (saveResult).
UPDATE weekly_duels d SET ended_at = r.decided_at, winner_id = r.winner_id
  FROM duel_results r WHERE r.duel_id = d.id AND d.ended_at IS NULL;
