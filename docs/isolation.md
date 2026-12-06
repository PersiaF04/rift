# Isolation levels for read-then-write races

Postgres defaults to `READ COMMITTED`, which allows lost updates and write skew. Every
race below names the level it relies on and the constraint that backs it (DDIA 8, 13).
`Db.tx(fn, {isolation})` sets the level explicitly and retries on SQLSTATE 40001/40P01.

| Race | Level and mechanism | Why |
| --- | --- | --- |
| **XP grants** (`xp_ledger`) | `READ COMMITTED` + `UNIQUE (player_id, source_kind, source_id)`; the idempotency key row (`UNIQUE (scope, key)`) is inserted in the same transaction. Totals are `SUM` over the append-only ledger, never a read-modify-write counter. | No read-then-write remains: the second grant for a source fails on the unique constraint, so a retry or double tap cannot award twice. |
| **Rota claims** (`quests.claimed_by`) | `READ COMMITTED` with `SELECT ... FOR UPDATE` on the quest row, then `UPDATE` only if `claimed_by IS NULL`; `UNIQUE (rota_id, slot)` stops duplicate slots. | The row lock makes two claimers queue, so the loser sees the winner's claim instead of overwriting it. |
| **Duel results** | `SERIALIZABLE` with retry (the `tx` helper does it), plus a unique constraint on the result row per duel. | A result depends on both players' submissions (a read of other rows), which row locks alone cannot protect from write skew. |
| **Outbox relay** | `READ COMMITTED` with `FOR UPDATE SKIP LOCKED`; the queue insert is `ON CONFLICT DO NOTHING` on the message id. | Concurrent relays take disjoint rows; a crash rolls back both the queue insert and `relayed_at`. |
| **Queue claim and ack** | `READ COMMITTED` with `FOR UPDATE SKIP LOCKED`; ack is `DELETE ... WHERE id AND lease_token`. | A stale ack after lease expiry matches 0 rows. Consumers insert `dedupe_seen` with the effect and ack only after commit. |

No AI model call runs inside any of these transactions: commit first, then enqueue.
