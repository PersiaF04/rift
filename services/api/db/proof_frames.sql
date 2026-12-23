-- Server-side duplicate frame rejection (E3.R6, #169). A redacted frame's SHA-256 backs at most one proof,
-- for any player, as before or after. Written in the SERIALIZABLE intake tx; the primary key is the backstop.
CREATE TABLE IF NOT EXISTS proof_frames (
  sha256   text PRIMARY KEY,
  proof_id text NOT NULL REFERENCES proofs(id)
);
