-- The judge's reason for a rejection (#517), which GET /v1/proofs/:proofId/verdict shows the player. Null while
-- pending, on approval and when the vendor gave none. Capped at the contract's 280 (packages/contracts verdict.ts).
ALTER TABLE proofs ADD COLUMN IF NOT EXISTS verdict_reason text
  CHECK (verdict_reason IS NULL OR char_length(verdict_reason) BETWEEN 1 AND 280);
