-- House-chat links and delivery dedupe for the notifier worker (E6.R6, #204).
-- One linked chat per household; a chat can belong to one household only.
-- Isolation: link/unlink/setOptIn are single statements under READ COMMITTED; the
-- PRIMARY KEY and UNIQUE (channel, chat_id) arbitrate concurrent links.
CREATE TABLE IF NOT EXISTS house_chat_links (
  household_id text PRIMARY KEY,
  channel      text NOT NULL CHECK (channel IN ('telegram', 'whatsapp')),
  chat_id      text NOT NULL CHECK (length(chat_id) BETWEEN 1 AND 128),
  chat_opt_in  boolean NOT NULL DEFAULT false,
  is_test_chat boolean NOT NULL DEFAULT true,
  linked_by    text NOT NULL,
  linked_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel, chat_id)
);
-- Dedupe by outbox pos: the unique key makes a redelivered event a no-op (DDIA 13).
CREATE TABLE IF NOT EXISTS house_chat_deliveries (
  event_pos    bigint PRIMARY KEY CHECK (event_pos >= 0),
  household_id text NOT NULL,
  delivered_at timestamptz NOT NULL DEFAULT now()
);
