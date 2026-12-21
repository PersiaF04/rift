# Backup and Account-Deletion Policy

Applies to every RIFT data store holding player state or derived artefacts (E14.R2).

## Hard-delete window and audit tombstones

- Account deletion schedules hard delete within **30 days** (`account.deletion_requested` -> `account.hard_deleted` via the transactional outbox).
- Primary Postgres rows are hard-deleted; only a non-PII audit tombstone (`tombstoneId`, SHA-256 `playerIdHash`, timestamps) is retained.

## Derived artefacts purged on hard delete

The `account.hard_deleted` outbox consumer removes all player-scoped data across every derived store before advancing its cursor:

1. **Ledgers**: weekly webtoon entries, panel renders, and public share links owned by the player.
2. **Leaderboards**: Redis sorted-set scores and household/global rank entries.
3. **Media**: object-storage proof frames, before/after thumbnails, and export bundles.
4. **Caches**: profile, status, entitlement, and session cache keys.
5. **Analytics**: player-keyed funnel and cohort event rows (aggregate counts remain anonymous).

## Encrypted backups and anti-resurrection on restore

- Automated Postgres snapshots and WAL archives are encrypted at rest and expire on a rolling **30-day** retention window; immutable backups are never mutated in place.
- Before any restored backup serves traffic or rebuilds derived state from the outbox, the restore runbook replays every `deletion_tombstones` record created after the backup LSN and emits `account.hard_deleted` through the relay so deleted accounts and derived artefacts cannot resurrect.

## AI vendors

- Judging and Ledger AI vendors run on **zero-retention** tiers only; no vendor-side erasure is required after hard delete.
