-- Idempotent Stripe webhook intake + entitlement grants (SERIALIZABLE / unique PK in one tx).
-- INSERT INTO stripe_webhook_events VALUES ($1, $2, $now) ON CONFLICT (event_id) DO NOTHING RETURNING event_id;
-- 0 rows returned = replay (skip grant/revoke); error rolls back so retries succeed.
CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  event_id    text PRIMARY KEY,
  event_type  text NOT NULL,
  received_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS entitlement_grants (
  event_id        text PRIMARY KEY REFERENCES stripe_webhook_events(event_id),
  player_id       text NOT NULL,
  subscription_id text,
  action          text NOT NULL CHECK (action IN ('grant', 'revoke')),
  applied_at      timestamptz NOT NULL
);
