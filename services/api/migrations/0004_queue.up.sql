-- id is the message id: the primary key dedupes enqueues.
CREATE TABLE queue_messages (
  id uuid PRIMARY KEY,
  topic text NOT NULL,
  aggregate_id text NOT NULL,
  outbox_id bigint,
  payload jsonb NOT NULL,
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX queue_messages_ready ON queue_messages (available_at, outbox_id);
-- A consumer inserts here in the same transaction as its effect.
CREATE TABLE dedupe_seen (
  consumer text NOT NULL,
  message_id uuid NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, message_id)
);
