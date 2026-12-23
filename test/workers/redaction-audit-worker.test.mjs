import { test } from "node:test";
import assert from "node:assert/strict";

import {
  createMemoryAuditStore,
  createRedactionAuditWorker,
  sanitizeAuditRow,
} from "../../services/workers/src/audit/worker.ts";

const row = (proofId, verdict = "passed", ts = "2026-12-06T09:00:00Z") => ({
  proofId, verdict, regionCount: 1, regionKinds: { face: 1 }, ts,
});

function fakeQueue(jobs) {
  const pending = [...jobs];
  const events = [];
  return {
    events,
    async poll() { return pending.shift() ?? null; },
    async ack(id) { events.push(`ack:${id}`); },
    async nack(id, reason) { events.push(`nack:${id}:${reason}`); },
  };
}

test("sanitizeAuditRow accepts clean metadata and rejects frame/image leaks or bad fields", () => {
  assert.deepEqual(sanitizeAuditRow(row("p-1")), row("p-1"));
  assert.equal(sanitizeAuditRow({ ...row("p-2"), frame: new Uint8Array(4) }), null);
  assert.equal(sanitizeAuditRow({ ...row("p-3"), imageUri: "file:///a.jpg" }), null);
  assert.equal(sanitizeAuditRow({ ...row("p-4"), verdict: "unknown" }), null);
  assert.equal(sanitizeAuditRow({ ...row("p-5"), regionKinds: { licensePlate: 1 } }), null);
  assert.equal(sanitizeAuditRow({ ...row("p-6"), ts: "not-a-date" }), null);
});

test("worker commits before acking and dedupes on proofId within and across batches", async () => {
  const store = createMemoryAuditStore();
  const queue = fakeQueue([
    { messageId: "m-1", rows: [row("p-1"), row("p-1"), row("p-2", "failed")] },
    { messageId: "m-2", rows: [row("p-2", "failed"), row("p-3")] },
  ]);
  const tracedStore = {
    async commitRows(rows) { queue.events.push(`commit:${rows.map((r) => r.proofId).join(",")}`); return store.commitRows(rows); },
  };
  const worker = createRedactionAuditWorker({ queue, store: tracedStore });

  const first = await worker.tick();
  assert.deepEqual(first, { messageId: "m-1", accepted: 2, inserted: 2, duplicates: 1, rejected: 0, failedVerdicts: 1 });
  const second = await worker.tick();
  assert.deepEqual(second, { messageId: "m-2", accepted: 2, inserted: 1, duplicates: 1, rejected: 0, failedVerdicts: 1 });
  assert.equal(await worker.tick(), null);
  assert.deepEqual(queue.events, ["commit:p-1,p-2", "ack:m-1", "commit:p-2,p-3", "ack:m-2"]);
  const stored = await store.listRows(new Date("2026-12-06T00:00:00Z"), new Date("2026-12-07T00:00:00Z"));
  assert.equal(stored.length, 3);
});

test("worker nacks without committing when any row carries frame data", async () => {
  const store = createMemoryAuditStore();
  const queue = fakeQueue([{ messageId: "m-leak", rows: [row("p-1"), { ...row("p-2"), pixels: [1, 2] }] }]);
  const worker = createRedactionAuditWorker({ queue, store });

  const out = await worker.tick();
  assert.equal(out.rejected, 1);
  assert.equal(out.inserted, 0);
  assert.deepEqual(queue.events, ["nack:m-leak:rejected_invalid_or_leaky_row"]);
  const stored = await store.listRows(new Date("2026-12-01T00:00:00Z"), new Date("2026-12-10T00:00:00Z"));
  assert.equal(stored.length, 0);
});

test("worker nacks and never acks when store commit fails", async () => {
  const queue = fakeQueue([{ messageId: "m-err", rows: [row("p-1")] }]);
  const failingStore = { async commitRows() { throw new Error("db_down"); } };
  const worker = createRedactionAuditWorker({ queue, store: failingStore });

  await assert.rejects(() => worker.tick(), /db_down/);
  assert.deepEqual(queue.events, ["nack:m-err:db_down"]);
});

test("sanitizeAuditRow rejects every malformed field and drops unknown keys", () => {
  const bad = [
    null, [row("p")], "p",
    { ...row("p"), proofId: " " }, { ...row("p"), proofId: 7 },
    { ...row("p"), regionCount: -1 }, { ...row("p"), regionCount: 1.5 }, { ...row("p"), regionCount: "1" },
    { ...row("p"), ts: 5 }, { ...row("p"), regionKinds: null }, { ...row("p"), regionKinds: [1] },
    { ...row("p"), regionKinds: { face: -1 } }, { ...row("p"), regionKinds: { text: 2.5 } },
    { ...row("p"), base64: "" }, { ...row("p"), pixelData: [] },
  ];
  for (const input of bad) assert.equal(sanitizeAuditRow(input), null, JSON.stringify(input));
  const ok = { proofId: "p-9", verdict: "failed", regionCount: 0, regionKinds: {}, ts: "2026-12-06T09:00:00Z", note: "kept out" };
  assert.deepEqual(sanitizeAuditRow(ok), { proofId: "p-9", verdict: "failed", regionCount: 0, regionKinds: {}, ts: ok.ts });
  assert.deepEqual(sanitizeAuditRow({ ...row("p-10"), regionKinds: { face: 1, text: 0, screen: 2, document: 3 } }).regionKinds, { face: 1, text: 0, screen: 2, document: 3 });
});
