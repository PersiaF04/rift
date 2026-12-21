# Data inventory

Personal and media data handled by RIFT, where it lives, and retention rules.

| Data | Where stored | Retention / vendor policy |
| --- | --- | --- |
| Proof nonces (`nonces`) | Postgres (`services/api/db/proof.sql`) | Short-lived single-use TTL; never shared externally |
| Device attestations | Verified in API memory via `AttestationVerifier` | Not persisted after verification |
| Redacted proof refs (`before_ref`, `after_ref`) | Postgres (`proofs`); encrypted media store only if kept | Frames redacted on device (fail closed); zero-retention AI vendor tiers only |
| Proof verdicts, appeals & XP awards | Postgres (`proofs`, `appeals`, `awards`, `xp_ledger`) | Authoritative game ledger; derived caches rebuilt from `outbox` |
