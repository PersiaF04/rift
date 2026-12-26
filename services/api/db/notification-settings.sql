-- Notification preferences per player (E11.R3, #517): quiet hours, the kinds turned off, a weekly cap and
-- smart send. One row per player; a save is a single upsert (INSERT ... ON CONFLICT DO UPDATE under READ
-- COMMITTED), so there is no read-then-write race to settle. `kinds_off` lists the kinds a player turned off,
-- so a kind added later starts on.
CREATE TABLE IF NOT EXISTS notification_settings (
  player_id   text PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  quiet_on    boolean NOT NULL,
  quiet_start smallint NOT NULL CHECK (quiet_start BETWEEN 0 AND 23),
  quiet_end   smallint NOT NULL CHECK (quiet_end BETWEEN 0 AND 23),
  kinds_off   text[] NOT NULL CHECK (kinds_off <@ ARRAY['rota_turn', 'rift_waiting', 'proof_judged', 'appeal_outcome',
                'rank_up', 'ledger_ready', 'duel_result', 'spot_check']::text[]),
  weekly_cap  smallint NOT NULL CHECK (weekly_cap BETWEEN 0 AND 50),
  smart_send  boolean NOT NULL,
  updated_at  timestamptz NOT NULL
);
