-- Non-camera proof intake schema (E3.R2: linked_service, housemate, recall).
-- Committed under SERIALIZABLE isolation with transactional outbox insert (DDIA 8, 12, 13).
CREATE TABLE IF NOT EXISTS non_camera_proofs (
  id              text PRIMARY KEY,
  player_id       text NOT NULL,
  rift_id         text NOT NULL,
  idempotency_key text NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('linked_service', 'housemate', 'recall')),
  strength_factor numeric(3,2) NOT NULL,
  status          text NOT NULL CHECK (status IN ('pending_verification', 'awaiting_confirmation')),
  dedupe_key      text,
  payload         jsonb NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS non_camera_proofs_dedupe_uidx
  ON non_camera_proofs (dedupe_key) WHERE dedupe_key IS NOT NULL;
