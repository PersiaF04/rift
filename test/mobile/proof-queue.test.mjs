import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { captureRedacted, createMemoryProofQueueStore, flushProofQueue, submitOrQueue } from "../../apps/mobile/src/lens/uploadQueue.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const nextKey = createKeyFactory(randomUUID), lens = createReplayLens(), riftId = "rift-desk";
const shotAt = async (capturedAt) => {
  const base = createReplayLens();
  return (await captureRedacted(createReplayLens({ capture: async () => ({ ...(await base.capture()), capturedAt }) }))).frame;
};
const pair = async () => [await shotAt("2026-01-01T10:00:00Z"), await shotAt("2026-01-01T10:01:00Z")];
function recording(scenario = "happy") {
  const real = createReplayProvider({ scenario, sleep: async () => {} }), calls = [];
  return { provider: { ...real, submitProof: (p, key) => (calls.push({ proof: p, key }), real.submitProof(p, key)) }, calls };
}

test("captureRedacted fails closed on camera or detector errors", async () => {
  assert.equal((await captureRedacted(lens)).surface, "desk");
  assert.equal(await captureRedacted(createReplayLens({ capture: async () => { throw new Error("cam busy"); } })), null);
  assert.equal(await captureRedacted(createReplayLens({ detect: async () => { throw new Error("model err"); } })), null);
});

test("online before/after capture seals and submits immediately without queueing", async () => {
  const { provider, calls } = recording(), store = createMemoryProofQueueStore();
  const [before, after] = await pair(), key = nextKey();
  const res = await submitOrQueue({ provider, store }, { riftId, before, after, key });
  assert.deepEqual([res.kind, res.receipt.status, calls.length, calls[0].key], ["sent", "pending_verification", 1, key]);
  assert.deepEqual(await store.list(), []);
});

test("offline capture queues redacted frames and flushes online with the same idempotency key and a fresh nonce", async () => {
  const offline = recording("offline"), online = recording("happy"), store = createMemoryProofQueueStore();
  const [before, after] = await pair(), key = nextKey();
  const queued = await submitOrQueue({ provider: offline.provider, store }, { riftId, before, after, key });
  assert.deepEqual([queued.kind, queued.error.kind, (await store.list()).length], ["queued", "offline", 1]);

  const flushed = await flushProofQueue({ provider: online.provider, store });
  assert.deepEqual([flushed.sent.length, flushed.sent[0].key, online.calls[0].key], [1, key, key]);
  assert.ok(online.calls[0].proof.nonce.length > 0);
  assert.deepEqual(await store.list(), []);
});

test("transient submit failure queues; still-offline flush stops early and increments attempts", async () => {
  const store = createMemoryProofQueueStore(), [b1, a1] = await pair(), [b2, a2] = await pair();
  const base = createReplayProvider({ sleep: async () => {} });
  const flaky = { ...base, submitProof: async () => ({ ok: false, error: { kind: "rate_limited", retryAfterSeconds: 30 } }) };
  assert.equal((await submitOrQueue({ provider: flaky, store }, { riftId, before: b1, after: a1, key: nextKey() })).kind, "queued");
  assert.equal((await submitOrQueue({ provider: flaky, store }, { riftId, before: b2, after: a2, key: nextKey() })).kind, "queued");

  const report = await flushProofQueue({ provider: recording("offline").provider, store });
  assert.equal(report.kept.length, 1, "stops flushing on offline instead of hammering every queued item");
  assert.deepEqual((await store.list()).map((r) => r.attempts), [2, 1]);
});

test("unredacted, out-of-order or unsealable frames never submit and never enter or leave the queue", async () => {
  const { provider, calls } = recording(), store = createMemoryProofQueueStore();
  const raw = await lens.capture(), [before, after] = await pair();
  assert.equal((await submitOrQueue({ provider, store }, { riftId, before: raw, after, key: nextKey() })).reason, "unredacted");
  assert.equal((await submitOrQueue({ provider, store }, { riftId, before: after, after: before, key: nextKey() })).reason, "out_of_order");
  const badAttest = async () => ({ kind: "app_attest", nonce: "wrong", token: "t" });
  assert.equal((await submitOrQueue({ provider, store, attest: badAttest }, { riftId, before, after, key: nextKey() })).reason, "seal_failed");
  assert.deepEqual(await store.list(), []);

  await store.put({ idempotencyKey: nextKey(), riftId, before: raw, after, queuedAt: new Date().toISOString(), attempts: 1 });
  const report = await flushProofQueue({ provider, store });
  assert.deepEqual(report.dropped.map((d) => d.reason), ["unredacted"]);
  assert.deepEqual([calls, await store.list()], [[], []]);
});

test("non-retryable server error does not queue and drops poison entries on flush", async () => {
  const base = createReplayProvider({ sleep: async () => {} });
  const bad = { ...base, submitProof: async () => ({ ok: false, error: { kind: "invalid", message: "bad proof" } }) };
  const store = createMemoryProofQueueStore(), [before, after] = await pair(), key = nextKey();
  assert.equal((await submitOrQueue({ provider: bad, store }, { riftId, before, after, key })).kind, "failed");
  assert.deepEqual(await store.list(), []);

  await store.put({ idempotencyKey: key, riftId, before, after, queuedAt: new Date().toISOString(), attempts: 1 });
  assert.deepEqual((await flushProofQueue({ provider: bad, store })).dropped.map((d) => d.reason), ["invalid"]);
  assert.deepEqual(await store.list(), []);
});
