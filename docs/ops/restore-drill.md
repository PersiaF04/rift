# Backup and restore drill (E17.R5)

Procedure and recorded drill log for restoring RIFT's Postgres database (`DATABASE_URL`, env name only — never commit credentials). Derived state in Redis (leaderboards, rate limits, presence) is rebuildable from the Postgres outbox (DDIA 12) and is not backed up separately.

## Procedure

1. **Take backup** from the source database using custom format:
   ```sh
   pg_dump "$DATABASE_URL" --format=custom --file=rift.dump
   ```
2. **Restore** into a clean target database (`RIFT_RESTORE_DATABASE_URL`):
   ```sh
   pg_restore --dbname="$RIFT_RESTORE_DATABASE_URL" --no-owner --exit-on-error rift.dump
   ```
3. **Verify database integrity:**
   - Readiness query `SELECT 1` succeeds (same check as `/readyz`).
   - Row counts and deterministic digests match source across all committed schemas (`services/api/db/proof.sql` today).
   - Primary-key and idempotency unique constraints reject duplicate inserts.
4. **Rebuild derived state:** Reset outbox relay consumer cursors as needed and run `services/realtime/src/relay/relay.ts` to repopulate Redis leaderboards from Postgres.

## Drill log

| Date | Commit | Environment | Schema & rows | Dump | Restore (RTO) | Checks | Result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-21 | `fc1d587` | Local `postgres:16-alpine` (PG 16.16) | `services/api/db/proof.sql` (`nonces`, 3 rows: active, consumed, expired) | 114 ms (1,822 B) | 66 ms | `SELECT 1` ok; 3/3 rows; md5 `5dc0907392eb0c4277276c4a138bd6f7` matched; `nonces_pkey` rejected duplicate | Pass (schema slice 1) |

## Remaining before launch

- Re-run this drill against managed Postgres with point-in-time recovery (PITR) once hosting is provisioned.
- Re-run after full tables (`proofs`, `jobs`, `outbox`, `awards`, `households`, `rota`) land (#5, #6, #7) and record Redis leaderboard rebuild time from the outbox (#10).
