-- Store subscriptions, one owner per receipt (E12.R2/R3). Times are epoch ms. Ingestion is ONE SERIALIZABLE tx:
--   INSERT INTO billing_events ... ON CONFLICT (provider, event_id) DO NOTHING RETURNING event_id;  -- 0 rows = duplicate
--   SELECT * FROM subscriptions WHERE provider = $1 AND original_transaction_id = $2 FOR UPDATE;
--   INSERT ... ON CONFLICT (provider, original_transaction_id) DO UPDATE ... (only if the reducer applied it).
CREATE TABLE IF NOT EXISTS subscriptions (
  provider                text   NOT NULL CHECK (provider IN ('stripe', 'storekit', 'play_billing')),
  original_transaction_id text   NOT NULL,
  player_id               text   NOT NULL,
  state                   text   NOT NULL CHECK (state IN
    ('trialing', 'active', 'grace_period', 'billing_retry', 'canceled', 'expired', 'revoked')),
  current_period_end      bigint NOT NULL,
  grace_ends_at           bigint,
  last_event_at           bigint NOT NULL,
  last_event_id           text   NOT NULL,
  UNIQUE (provider, original_transaction_id)
);
CREATE INDEX IF NOT EXISTS subscriptions_player_idx ON subscriptions (player_id);

CREATE TABLE IF NOT EXISTS billing_events (
  provider                text   NOT NULL,
  event_id                text   NOT NULL,
  original_transaction_id text   NOT NULL,
  kind                    text   NOT NULL,
  occurred_at             bigint NOT NULL,
  received_at             bigint NOT NULL,
  UNIQUE (provider, event_id)
);
