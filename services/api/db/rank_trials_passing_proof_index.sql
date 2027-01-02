-- The verdict's rankUp looks a proof up by the trial it passed and, for trials an older API instance passed without
-- passing_proof_id, by its trial task; neither column was indexed on its own.
CREATE INDEX IF NOT EXISTS rank_trials_passing_proof_idx ON rank_trials (passing_proof_id) WHERE passing_proof_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS rank_trial_tasks_proof_idx ON rank_trial_tasks (proof_id) WHERE proof_id IS NOT NULL;
