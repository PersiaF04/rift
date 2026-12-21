# Account deletion and backup retention policy (E14.R2)

When a player confirms account deletion (#81, #119), RIFT hard-deletes their primary account and every derived artefact within **30 days**, keeping only a non-PII **audit tombstone** (`accountId`, `requestedAt`, `deletedAt`, `hardDeleteDueAt`).

## Derived artefacts purged on `account.deleted`

Deletion commits the primary row removal, writes the audit tombstone, and appends an `account.deleted` outbox event in the same transaction. The outbox relay (`services/realtime/src/relay/relay.ts`) fans out idempotent purges across all five derived stores and dead-letters any permanent failure for operator intervention:

| Artefact kind | Store | What is removed |
| --- | --- | --- |
| **Ledgers** | Weekly webtoon & share-link store | Player Ledger editions, panels, narration and active public share links |
| **Leaderboards** | Redis sorted sets (outbox-fed) | Household and friends rank entries; Postgres rebuilds cannot re-add deleted accounts |
| **Media** | Encrypted object storage | All player-kept proof and Ledger objects (live frames are never stored) |
| **Caches** | Redis caches & presence | Profile/session caches, realtime presence keys and per-user rate-limit buckets |
| **Analytics** | Privacy-preserving event store | All telemetry/funnel rows linked to the player's account or subject id |

## Backup policy and restore-time tombstone replay

- **Retention window:** Managed Postgres point-in-time recovery (PITR) WAL and encrypted daily snapshots expire automatically after **30 days**, matching the hard-delete SLA.
- **No resurrection on restore:** Audit tombstones live in a dedicated append-only table outside the restored point-in-time image (replicated to a separate vault). Any backup restore drill or disaster recovery must run tombstone replay (`replayTombstonesOnRestore`) across Postgres and all five derived stores before reopening traffic, guaranteeing deleted accounts and artefacts never reappear.
- **Object storage and AI vendors:** Media buckets disable indefinite object-version retention (deleted keys purge within 24 h); AI judging uses zero-retention vendor tiers only (`AGENTS.md`, `docs/data-inventory.md`).
