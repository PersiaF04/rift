import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { captureStep, captureSummary, createMemoryQueue, flushedJudgingParams, flushQueue, judgingParams, sealAndSend } from "../../apps/mobile/src/lens/capture.ts";
import { destination } from "../../apps/mobile/src/navigation/linking.ts";
import { route } from "../../apps/mobile/src/navigation/routes.ts";
import { isRedacted } from "../../apps/mobile/src/lens/redact.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const riftId = "rift-desk", lens = createReplayLens();
const spy = (scenario = "normal") => {
  const real = createReplayProvider({ scenario, sleep: async () => {} }), calls = [];
  return { calls, provider: { ...real, submitProof: (p, k) => (calls.push({ p, k }), real.submitProof(p, k)) } };
};

test("captureStep returns a redacted frame and fails closed when capture or detection throws", async () => {
  const ok = await captureStep(lens);
  assert.ok(ok && isRedacted(ok.frame));
  assert.match(captureSummary(ok, "Before"), /^Before: ready \(hidden on this phone: face\)$/);
  assert.equal(captureSummary(null, "After"), "After: not captured");
  assert.equal(await captureStep(createReplayLens({ capture: async () => { throw new Error("cam"); } })), null);
  assert.equal(await captureStep(createReplayLens({ detect: async () => { throw new Error("ml"); } })), null);
});

test("sealAndSend submits redacted before/after proof in replay and refuses unredacted frames", async () => {
  const { provider, calls } = spy(), queue = createMemoryQueue(), [before, after] = [await captureStep(lens), await captureStep(lens)];
  const sent = await sealAndSend({ riftId, before: before.frame, after: after.frame, provider, queue, key: randomUUID(), nonce: { value: "stale", expiresAt: "2000-01-01T00:00:00Z" } });
  assert.equal(sent.ok && !sent.queued && sent.receipt.status, "pending_verification");
  assert.notEqual(calls[0].p.nonce, "stale", "expired cached nonce is refreshed before sealing");
  assert.equal(calls.length, 1);
  assert.equal(queue.list().length, 0);
  const bad = await sealAndSend({ riftId, before: await lens.capture(), after: after.frame, provider, queue, key: randomUUID() });
  assert.deepEqual(bad, { ok: false, kind: "redaction_failed" });
  assert.equal(calls.length, 1, "unredacted frames never touch the provider");
});

test("offline submit queues the sealed proof and flushQueue sends it with the same idempotency key", async () => {
  const online = spy("normal"), offline = spy("offline"), queue = createMemoryQueue(), key = randomUUID();
  const nonce = (await online.provider.getProofNonce(riftId)).value, [before, after] = [await captureStep(lens), await captureStep(lens)];
  assert.deepEqual(await sealAndSend({ riftId, before: before.frame, after: after.frame, provider: offline.provider, queue, key, nonce }), { ok: true, queued: true });
  await sealAndSend({ riftId, before: before.frame, after: after.frame, provider: offline.provider, queue, key, nonce });
  assert.equal(queue.list().length, 1, "same key does not duplicate queued entries");
  assert.deepEqual(await flushQueue(offline.provider, queue), { sent: [], pending: 1, dropped: 0 });
  const flushed = await flushQueue(online.provider, queue);
  assert.equal(flushed.sent.length, 1);
  assert.equal(flushed.sent[0].riftId, riftId);
  assert.equal(flushed.pending, 0);
  assert.equal(online.calls[0].k, key);
});

test("flushQueue drops a tampered unredacted queue entry without calling the provider", async () => {
  const { provider, calls } = spy(), queue = createMemoryQueue(), raw = await lens.capture();
  queue.enqueue({ key: randomUUID(), queuedAt: new Date().toISOString(),
    proof: { riftId, nonce: "n", before: raw, after: raw, attestation: { kind: "placeholder", nonce: "n", token: null } } });
  assert.deepEqual(await flushQueue(provider, queue), { sent: [], pending: 0, dropped: 1 });
  assert.equal(calls.length, 0);
});

test("S6 carries the server's proof id to S8, so the appeal targets that proof", async () => {
  assert.deepEqual(judgingParams(riftId), { riftId });
  const real = createReplayProvider({ scenario: "normal", sleep: async () => {} });
  const [b, a] = [await captureStep(lens), await captureStep(lens)];
  const res = await sealAndSend({ riftId, before: b.frame, after: a.frame, provider: real, queue: createMemoryQueue(), key: randomUUID() });
  assert.ok(res.ok && !res.queued);
  const params = judgingParams(riftId, res.receipt);
  assert.deepEqual(params, { riftId, proofId: res.receipt.proofId });
  assert.notEqual(params.proofId, "proof-replay");
});

test("a flush pairs each sent receipt with its own Rift, so S7 never shows one Rift's proof under another", async () => {
  const offline = spy("offline"), online = spy("normal"), queue = createMemoryQueue();
  for (const id of ["rift-sink", "rift-desk"]) {
    const [b, a] = [await captureStep(lens), await captureStep(lens)];
    await sealAndSend({ riftId: id, before: b.frame, after: a.frame, provider: offline.provider, queue, key: randomUUID(), nonce: (await online.provider.getProofNonce(id)).value });
  }
  const { sent } = await flushQueue(online.provider, queue);
  assert.deepEqual(sent.map((s) => s.riftId), ["rift-sink", "rift-desk"]);
  assert.deepEqual(flushedJudgingParams(sent, "rift-sink"), { riftId: "rift-sink", proofId: sent[0].receipt.proofId });
  assert.deepEqual(flushedJudgingParams(sent, "rift-floor"), { riftId: "rift-desk", proofId: sent[1].receipt.proofId });
  assert.equal(flushedJudgingParams([], riftId), undefined);
});

test("ProofCaptureScreen routes a flush through flushedJudgingParams, not the last receipt under the screen's Rift", () => {
  const src = readFileSync("apps/mobile/src/screens/ProofCaptureScreen.tsx", "utf8");
  assert.match(src, /flushedJudgingParams\(out\.sent, riftId\)/);
  assert.doesNotMatch(src, /out\.sent\.at\(-1\)/);
});

test("S7 -> S8 carries the proof id, and the S8 appeal targets that proof under a neutral route title", async () => {
  const real = createReplayProvider({ scenario: "rejected", sleep: async () => {} });
  const [b, a] = [await captureStep(lens), await captureStep(lens)];
  const res = await sealAndSend({ riftId, before: b.frame, after: a.frame, provider: real, queue: createMemoryQueue(), key: randomUUID() });
  const s8 = destination("Judging", judgingParams(riftId, res.receipt));
  assert.equal(s8.name, "Result");
  assert.equal(s8.params.proofId, res.receipt.proofId);
  assert.equal((await real.appeal(s8.params.proofId, randomUUID())).value.proofId, res.receipt.proofId);
  assert.equal(route("Result").title, "Result");
});

test("sealAndSend checks redaction before any network call, keeps a fresh nonce, and maps each failure", async () => {
  const [before, after] = [await captureStep(lens), await captureStep(lens)];
  const real = createReplayProvider({ sleep: async () => {} }), fresh = (await real.getProofNonce(riftId)).value;
  const fake = ({ nonce, submit } = {}) => {
    const calls = { nonce: 0, submit: [] };
    const provider = {
      ...real,
      getProofNonce: async (id) => (calls.nonce++, nonce ?? real.getProofNonce(id)),
      submitProof: async (p, k) => (calls.submit.push(p), submit ?? real.submitProof(p, k)),
    };
    return { calls, provider };
  };
  const send = (provider, extra = {}) => sealAndSend({ riftId, before: before.frame, after: after.frame, provider, queue: createMemoryQueue(), key: randomUUID(), ...extra });

  const none = fake();
  assert.deepEqual(await send(none.provider, { before: null }), { ok: false, kind: "redaction_failed" });
  assert.deepEqual(await send(none.provider, { after: await lens.capture() }), { ok: false, kind: "redaction_failed" });
  assert.deepEqual(none.calls, { nonce: 0, submit: [] }, "a missing or unredacted frame never reaches the provider");

  const kept = fake();
  await send(kept.provider, { nonce: fresh });
  assert.equal(kept.calls.nonce, 0); assert.equal(kept.calls.submit[0].nonce, fresh.value);

  const err = (kind) => ({ ok: false, error: { kind } });
  assert.deepEqual(await send(fake({ nonce: err("offline") }).provider), { ok: false, kind: "offline" });
  assert.deepEqual(await send(fake({ nonce: err("unavailable") }).provider), { ok: false, kind: "unavailable" });
  assert.deepEqual(await send(fake({ submit: err("invalid") }).provider, { nonce: fresh }), { ok: false, kind: "invalid" });
  assert.deepEqual(await send(fake({ submit: err("conflict") }).provider, { nonce: fresh }), { ok: false, kind: "unavailable" });
  assert.deepEqual(await send(fake({ submit: err("rate_limited") }).provider, { nonce: fresh }), { ok: true, queued: true });
});
