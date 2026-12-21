-- Reading quests schema (E5.R3: books, chapters, Recall link).
-- Double-payment race is closed by PRIMARY KEY (book_id, chapter_number), UNIQUE idempotency_key,
-- and conditional UPDATE ... WHERE paid_at IS NULL under SERIALIZABLE isolation.
CREATE TABLE IF NOT EXISTS reading_books (
  id text PRIMARY KEY, player_id text NOT NULL, title text NOT NULL, author text,
  total_chapters int NOT NULL CHECK (total_chapters > 0),
  effort smallint NOT NULL CHECK (effort IN (1, 2, 3)), created_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS reading_chapters (
  book_id text NOT NULL REFERENCES reading_books(id),
  chapter_number int NOT NULL CHECK (chapter_number > 0),
  title text, notes text,
  status text NOT NULL CHECK (status IN ('logged', 'recall_pending', 'recall_failed', 'paid')),
  recall_id text UNIQUE, xp_awarded int, paid_at timestamptz, idempotency_key text UNIQUE,
  PRIMARY KEY (book_id, chapter_number)
);
