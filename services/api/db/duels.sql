-- Weekly XP duels (E10.R4). Settlement runs at SERIALIZABLE with SELECT ... FOR UPDATE
-- on weekly_duels, a PK on duel_results(duel_id), and an outbox insert in the same tx.
CREATE TABLE IF NOT EXISTS weekly_duels (
  id              text PRIMARY KEY,
  week_key        text NOT NULL,
  challenger_id   text NOT NULL,
  opponent_id     text NOT NULL,
  ends_at         timestamptz NOT NULL,
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'settled')),
  idempotency_key text NOT NULL UNIQUE,
  CHECK (challenger_id <> opponent_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS weekly_duels_pair_week_idx
  ON weekly_duels (week_key, LEAST(challenger_id, opponent_id), GREATEST(challenger_id, opponent_id));

CREATE TABLE IF NOT EXISTS duel_results (
  duel_id         text PRIMARY KEY REFERENCES weekly_duels(id),
  challenger_xp   integer NOT NULL CHECK (challenger_xp >= 0),
  opponent_xp     integer NOT NULL CHECK (opponent_xp >= 0),
  winner_id       text,
  decided_at      timestamptz NOT NULL,
  isolation_level text NOT NULL DEFAULT 'SERIALIZABLE'
);
