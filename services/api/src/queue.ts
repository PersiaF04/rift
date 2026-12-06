import type { Db, Queryable } from "./db/ports.ts";
import type { QueueMessage } from "./events.ts";

type Enqueue = { id: string; topic: string; aggregateId: string; outboxId?: number | null; payload: unknown };

/** Dedupes on message id: returns false when the id was already queued. */
export async function enqueue(q: Queryable, m: Enqueue): Promise<boolean> {
  const r = await q.query(
    "INSERT INTO queue_messages (id, topic, aggregate_id, outbox_id, payload) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING",
    [m.id, m.topic, m.aggregateId, m.outboxId ?? null, JSON.stringify(m.payload)],
  );
  return r.rowCount === 1;
}

/** Leases up to `n` ready messages; SKIP LOCKED lets consumers claim in parallel. */
export async function claim(db: Db, n: number, visibilityMs: number, now: Date): Promise<QueueMessage[]> {
  const { rows } = await db.query<Record<string, unknown>>(
    `UPDATE queue_messages SET lease_token = gen_random_uuid(), lease_expires_at = $2::timestamptz + ($3 || ' milliseconds')::interval, attempts = attempts + 1
     WHERE id IN (
       SELECT id FROM queue_messages
       WHERE available_at <= $2 AND (lease_expires_at IS NULL OR lease_expires_at <= $2)
       ORDER BY outbox_id NULLS LAST, id FOR UPDATE SKIP LOCKED LIMIT $1)
     RETURNING id, topic, aggregate_id, outbox_id, payload, lease_token`,
    [n, now.toISOString(), String(visibilityMs)],
  );
  // UPDATE ... RETURNING has no order; consumers process in (aggregate, outbox id) order.
  const out = rows.map((r) => ({
    id: r.id as string,
    topic: r.topic as string,
    aggregateId: r.aggregate_id as string,
    outboxId: r.outbox_id === null ? null : Number(r.outbox_id),
    payload: r.payload,
    leaseToken: r.lease_token as string,
  }));
  return out.sort((a, b) => (a.outboxId ?? Infinity) - (b.outboxId ?? Infinity));
}

/** Deletes the message only if the caller still holds the lease; a stale ack affects 0 rows. */
export async function ack(q: Queryable, id: string, leaseToken: string): Promise<boolean> {
  const r = await q.query("DELETE FROM queue_messages WHERE id = $1 AND lease_token = $2", [id, leaseToken]);
  return r.rowCount === 1;
}

/**
 * At-least-once delivery, effect once per consumer: the dedupe row and the effect commit
 * together, and the ack happens only after that commit. No AI call belongs in `effect`.
 */
export async function consume(
  db: Db,
  consumer: string,
  msg: QueueMessage,
  effect: (tx: Queryable, msg: QueueMessage) => Promise<void>,
): Promise<{ applied: boolean; acked: boolean }> {
  const applied = await db.tx(async (tx) => {
    const seen = await tx.query("INSERT INTO dedupe_seen (consumer, message_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [consumer, msg.id]);
    if (seen.rowCount === 0) return false;
    await effect(tx, msg);
    return true;
  });
  return { applied, acked: await ack(db, msg.id, msg.leaseToken) };
}
