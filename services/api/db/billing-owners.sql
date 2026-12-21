-- One player per store subscription + monotonic event order (#171, threat model E12.R2/E12.R3).
-- In the same tx as the stripe_webhook_events insert:
--   SELECT player_id, last_event_at FROM billing_subscriptions WHERE provider = $1 AND original_transaction_id = $2 FOR UPDATE;
--   orderSubscriptionEvent(): 'conflict' → ROLLBACK (409); 'stale' → keep the event row, skip the grant;
--   'apply' → grant, then INSERT ... ON CONFLICT (provider, original_transaction_id)
--             DO UPDATE SET last_event_at = EXCLUDED.last_event_at WHERE billing_subscriptions.player_id = EXCLUDED.player_id.
-- The primary key binds a Stripe sub / Apple original_transaction_id / Play purchase token to exactly one player_id.
CREATE TABLE IF NOT EXISTS billing_subscriptions (
  provider                text NOT NULL CHECK (provider IN ('stripe', 'storekit', 'play_billing')),
  original_transaction_id text NOT NULL,
  player_id               text NOT NULL,
  last_event_at           bigint NOT NULL,
  PRIMARY KEY (provider, original_transaction_id)
);
CREATE INDEX IF NOT EXISTS billing_subscriptions_player_idx ON billing_subscriptions (player_id);
