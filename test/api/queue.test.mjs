import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { freshDb, skip } from "./helper.mjs";
import { enqueue, claim, ack, consume } from "../../services/api/src/queue.ts";
import { appendOutbox, relayOnce } from "../../services/api/src/outbox.ts";

// available_at defaults to the database clock, so the fake clock starts just after it.
const NOW = new Date(Date.now() + 5000);
const later = (ms) => new Date(NOW.getTime() + ms);
const msg = (o = {}) => ({ id: randomUUID(), topic: "t", aggregateId: "a1", payload: { n: 1 }, ...o });
const count = async (db, t) => (await db.query(`SELECT 1 FROM ${t}`)).rowCount;

test("duplicate message ids are enqueued once", { skip }, async () => {
  const t = await freshDb();
  try {
    const m = msg();
    assert.equal(await enqueue(t.db, m), true);
    assert.equal(await enqueue(t.db, m), false);
    assert.equal(await count(t.db, "queue_messages"), 1);
  } finally { await t.done(); }
});

test("a crash before ack redelivers and dedupe makes the effect a no-op", { skip }, async () => {
  const t = await freshDb();
  try {
    await enqueue(t.db, msg());
    let effects = 0;
    const effect = async () => { effects++; };
    const [first] = await claim(t.db, 1, 1000, NOW);
    // consumer commits its effect, then crashes before ack: simulate with the tx only
    await t.db.tx((tx) => tx.query("INSERT INTO dedupe_seen (consumer, message_id) VALUES ('c', $1)", [first.id]));
    effects++;
    assert.deepEqual(await claim(t.db, 1, 1000, NOW), []); // lease still held
    const [again] = await claim(t.db, 1, 1000, later(2000));
    assert.equal(again.id, first.id);
    const r = await consume(t.db, "c", again, effect);
    assert.deepEqual(r, { applied: false, acked: true });
    assert.equal(effects, 1);
    assert.equal(await count(t.db, "queue_messages"), 0);
  } finally { await t.done(); }
});

test("a stale ack after lease expiry affects 0 rows; the new holder's ack works", { skip }, async () => {
  const t = await freshDb();
  try {
    await enqueue(t.db, msg());
    const [old] = await claim(t.db, 1, 1000, NOW);
    const [fresh] = await claim(t.db, 1, 1000, later(2000));
    assert.equal(await ack(t.db, old.id, old.leaseToken), false);
    assert.equal(await ack(t.db, fresh.id, fresh.leaseToken), true);
  } finally { await t.done(); }
});

test("the effect and the dedupe row commit atomically", { skip }, async () => {
  const t = await freshDb();
  try {
    await enqueue(t.db, msg());
    const [m] = await claim(t.db, 1, 1000, NOW);
    await assert.rejects(consume(t.db, "c", m, async () => { throw new Error("boom"); }), /boom/);
    assert.equal(await count(t.db, "dedupe_seen"), 0);
    assert.equal(await count(t.db, "queue_messages"), 1); // not acked
  } finally { await t.done(); }
});

test("concurrent claims never hand out the same message", { skip }, async () => {
  const t = await freshDb();
  try {
    for (let i = 0; i < 6; i++) await enqueue(t.db, msg());
    const got = (await Promise.all([1, 2, 3].map(() => claim(t.db, 4, 1000, NOW)))).flat();
    assert.equal(new Set(got.map((m) => m.id)).size, 6);
  } finally { await t.done(); }
});

test("relay: a failure between queue insert and relayed_at rolls back both", { skip }, async () => {
  const t = await freshDb();
  try {
    await t.db.tx((tx) => appendOutbox(tx, { aggregateId: "a1", eventType: "xp.granted", payload: { xp: 5 } }));
    await assert.rejects(relayOnce(t.db, 10, { beforeMark: () => { throw new Error("crash"); } }), /crash/);
    assert.equal(await count(t.db, "queue_messages"), 0);
    assert.equal(await relayOnce(t.db, 10), 1);
    assert.equal(await count(t.db, "queue_messages"), 1);
    assert.equal(await relayOnce(t.db, 10), 0);
  } finally { await t.done(); }
});

test("relay: concurrent relays make no duplicates and keep per-aggregate order", { skip }, async () => {
  const t = await freshDb();
  try {
    for (let i = 0; i < 12; i++) {
      await t.db.tx((tx) => appendOutbox(tx, { aggregateId: `a${i % 2}`, eventType: "e", payload: { i } }));
    }
    const done = await Promise.all([1, 2, 3].map(() => relayOnce(t.db, 5)));
    assert.equal(done.reduce((a, b) => a + b, 0), 12);
    assert.equal(await count(t.db, "queue_messages"), 12);
    const msgs = await claim(t.db, 20, 1000, NOW);
    for (const agg of ["a0", "a1"]) {
      const ids = msgs.filter((m) => m.aggregateId === agg).map((m) => m.outboxId);
      assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
    }
  } finally { await t.done(); }
});
