-- The proof whose approval passed a Rank Trial, written by commitPass in the pass transaction. The verdict's rankUp
-- reads it, so it never has to guess the passing proof from approved_at.
ALTER TABLE rank_trials ADD COLUMN IF NOT EXISTS passing_proof_id text;

-- Trials passed before this column existed: the task with the single latest approved_at is the best record there is
-- (those stamps came from now(), which can be out of order under a lock race). A tie leaves it null, so no rank up
-- is shown rather than two.
UPDATE rank_trials t SET passing_proof_id = latest.proof_id
  FROM (SELECT DISTINCT ON (trial_id) trial_id, proof_id, approved_at,
               count(*) OVER (PARTITION BY trial_id, approved_at) AS tied
          FROM rank_trial_tasks WHERE approved_at IS NOT NULL AND proof_id IS NOT NULL
         ORDER BY trial_id, approved_at DESC) latest
 WHERE latest.trial_id = t.id AND t.status = 'passed' AND t.passing_proof_id IS NULL AND latest.tied = 1;
