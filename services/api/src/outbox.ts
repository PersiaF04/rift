import { randomUUID } from "node:crypto";
import type { Db, Queryable } from "./db/ports.ts";
import type { OutboxEvent } from "./events.ts";
import { enqueue } from "./queue.ts";

/** Call inside the same transaction as the state change, so event and effect commit together. */
export async function appendOutbox(q: Queryable, e: OutboxEvent): Promise<string> {
  const messageId = e.messageId ?? randomUUID();
  await q.query("INSERT INTO outbox (message_id, aggregate_id, event_type, payload) VALUES ($1,$2,$3,$4)", [
    messageId,
    e.aggregateId,
    e.eventType,
    JSON.stringify(e.payload),
  ]);
  return messageId;
}

/**
 * One relay pass. Queue insert and `relayed_at` share a transaction: a crash rolls back
 * both and the retry reuses the same message id, so no duplicate is queued. Order is per
 * aggregate only (concurrent relays may commit out of global order).
 */
export async function relayOnce(db: Db, n: number, hooks: { beforeMark?: () => void } = {}): Promise<number> {
  return db.tx(async (tx) => {
    const { rows } = await tx.query<{ id: string; message_id: string; aggregate_id: string; event_type: string; payload: unknown }>(
      "SELECT id, message_id, aggregate_id, event_type, payload FROM outbox WHERE relayed_at IS NULL ORDER BY id FOR UPDATE SKIP LOCKED LIMIT $1",
      [n],
    );
    for (const r of rows) {
      await enqueue(tx, { id: r.message_id, topic: r.event_type, aggregateId: r.aggregate_id, outboxId: Number(r.id), payload: r.payload });
    }
    hooks.beforeMark?.();
    if (rows.length) await tx.query("UPDATE outbox SET relayed_at = now() WHERE id = ANY($1::bigint[])", [rows.map((r) => r.id)]);
    return rows.length;
  });
}
