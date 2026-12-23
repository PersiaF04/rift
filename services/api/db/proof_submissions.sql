-- Proof intake (slice 2: non-camera submissions with idempotency and external-event dedupe).
-- Isolation: READ COMMITTED; unique constraints close duplicate/replay races atomically on INSERT (DDIA 8, 13).
CREATE TABLE IF NOT EXISTS proof_submissions (
  proof_id          text PRIMARY KEY,
  player_id         text NOT NULL,
  rift_id           text NOT NULL,
  kind              text NOT NULL CHECK (kind IN ('camera', 'linked_service', 'housemate', 'recall')),
  status            text NOT NULL,
  strength_factor   numeric(3,2) NOT NULL,
  idempotency_key   text NOT NULL,
  payload_hash      text NOT NULL,
  provider          text,
  external_event_id text,
  created_at        timestamptz NOT NULL,
  UNIQUE (player_id, idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS proof_submissions_external_event_idx
  ON proof_submissions (provider, external_event_id)
  WHERE provider IS NOT NULL AND external_event_id IS NOT NULL;
