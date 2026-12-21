-- Reading quests (E5.R3): books, chapters, and one-time chapter payouts.
-- Payout race closed in SERIALIZABLE (or SELECT ... FOR UPDATE) + UNIQUE (book_id, chapter_number) + paid_at IS NULL.
CREATE TABLE IF NOT EXISTS books (
  id text PRIMARY KEY, player_id text NOT NULL, title text NOT NULL, author text,
  total_chapters integer NOT NULL CHECK (total_chapters > 0), created_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS chapters (
  id text PRIMARY KEY, book_id text NOT NULL REFERENCES books(id), player_id text NOT NULL,
  chapter_number integer NOT NULL CHECK (chapter_number > 0), title text,
  status text NOT NULL CHECK (status IN ('unread', 'recall_pending', 'completed')),
  recall_id text UNIQUE, idempotency_key text UNIQUE, paid_at timestamptz,
  UNIQUE (book_id, chapter_number)
);
CREATE TABLE IF NOT EXISTS chapter_payouts (
  book_id text NOT NULL REFERENCES books(id), chapter_number integer NOT NULL, player_id text NOT NULL,
  recall_id text NOT NULL UNIQUE, idempotency_key text NOT NULL UNIQUE,
  xp integer NOT NULL CHECK (xp > 0), paid_at timestamptz NOT NULL,
  PRIMARY KEY (book_id, chapter_number)
);
