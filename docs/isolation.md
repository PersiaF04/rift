# Isolation levels for read-then-write races

Every read-then-write race names its Postgres isolation level and its unique-constraint backstop (DDIA 8, 13).

| Race | Isolation | Mechanism | Backstop |
| --- | --- | --- | --- |
| Idempotent command replay | `READ COMMITTED` | `INSERT ... ON CONFLICT DO NOTHING` in same tx | `PRIMARY KEY (scope, key)` on `idempotency_keys` |
| Invite redemption (`joinHousehold`) | `READ COMMITTED` | `SELECT ... FOR UPDATE OF i` | `CHECK (uses <= max_uses)` + `PRIMARY KEY (household_id, player_id)` |
| Household leave & lead handover | `READ COMMITTED` | `SELECT 1 FROM households WHERE id=$1 FOR UPDATE` | serialises concurrent leaves per household |
| Weekly rota generation | `READ COMMITTED` | `INSERT ... ON CONFLICT DO NOTHING` | `UNIQUE (household_id, week_start)` on `rota_weeks` |
| Rota slot claim (`claimSlot`) | `READ COMMITTED` | `SELECT ... FOR UPDATE OF s` | `UNIQUE INDEX claims_one_active (slot_id) WHERE released_at IS NULL` |
| Rota swap acceptance (`acceptSwap`) | `READ COMMITTED` | `FOR UPDATE` on swap, then slots `ORDER BY s.id` | ordered locks prevent deadlocks; owners re-checked under lock |
| Confirmation record (`recordConfirmation`) | `READ COMMITTED` | `SELECT ... FOR UPDATE OF s` + `ON CONFLICT DO NOTHING` | `UNIQUE (proof_id, confirmer_id)` + `confirmations_one_decisive` |
| XP grant (`grantOnce`) | `SERIALIZABLE` | `INSERT ... ON CONFLICT (proof_id) DO NOTHING` in the verdict or appeal tx | `PRIMARY KEY (proof_id)` on `xp_grants` |
| Duel result (`settleWeeklyDuel`) | `SERIALIZABLE` | `SELECT ... FOR UPDATE` on `weekly_duels`, result and outbox row in the same tx | `PRIMARY KEY (duel_id)` on `duel_results` |
