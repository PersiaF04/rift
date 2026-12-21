import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { gate } from "../../apps/mobile/src/lens/gates.ts";
import { sealProof, submitProof } from "../../apps/mobile/src/lens/proof.ts";
import { isRedacted, redact } from "../../apps/mobile/src/lens/redact.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const now = new Date(), lens = createReplayLens(), riftId = "rift-desk", scene = (regions) => async () => ({ surface: "desk", regions });
const px = (f, x, y) => [...f.rgba.slice((y * f.width + x) * 4, (y * f.width + x) * 4 + 4)];
const shot = async (detect = lens.detect) => (await redact(await lens.capture(), detect))?.frame ?? null;
async function replay() { // a replay provider that records every upload, and a nonce it issued
  const real = createReplayProvider({ sleep: async () => {} }), uploads = [], submitProof = (p, k) => (uploads.push(p), real.submitProof(p, k));
  return { provider: { ...real, submitProof }, uploads, nonce: (await real.getProofNonce(riftId)).value };
}

test("face pixels are pixelated into blocks, the rest and the input frame are untouched", async () => {
  const raw = await lens.capture(), scan = await redact(raw, lens.detect);
  assert.ok(isRedacted(scan.frame) && !isRedacted(raw));
  assert.equal(scan.surface, "desk");
  assert.equal(scan.confidence, 0.92);
  assert.deepEqual(px(scan.frame, 8, 8), px(scan.frame, 10, 10), "one block is one colour");
  assert.notDeepEqual(px(raw, 8, 8), px(raw, 10, 10));
  assert.deepEqual([px(scan.frame, 40, 30), px(scan.frame, 7, 7)], [px(raw, 40, 30), px(raw, 7, 7)]);
  assert.ok(isRedacted((await redact(raw, scene([]))).frame), "a frame with nothing private still passes the gate");
});

test("redaction fails closed: a detector error, a bad region or a bad buffer returns null", async () => {
  const raw = await lens.capture(), bad = (box) => scene([{ kind: "screen", box }]);
  assert.equal(await redact(raw, async () => { throw new Error("model crashed"); }), null);
  for (const w of [Number.NaN, 0]) assert.equal(await redact(raw, bad({ x: 1, y: 1, w, h: 4 })), null);
  assert.equal(await redact({ ...raw, rgba: raw.rgba.slice(4) }, lens.detect), null);
});

test("redacted frames seal only in order, inside the nonce's life, with a matching attestation, and upload in replay", async () => {
  const { provider, uploads, nonce } = await replay(), [before, after] = [await shot(), await shot()];
  const proof = await sealProof({ riftId, nonce, before, after, now });
  assert.deepEqual(proof.attestation, { kind: "placeholder", nonce: nonce.value, token: null });
  assert.equal((await submitProof(provider, proof, randomUUID())).value.status, "pending_verification");
  assert.deepEqual(uploads.map((u) => [u.nonce, u.beforeRef, u.afterRef]), [[nonce.value, before.id, after.id]]);
  const base = { riftId, nonce, before, after, now };
  assert.equal(await sealProof({ ...base, now: new Date(now.getTime() + 600_000) }), null);
  assert.equal(await sealProof({ ...base, before: after, after: { ...before, capturedAt: "2000-01-01T00:00:00Z" } }), null);
  assert.equal(await sealProof({ ...base, attest: async () => ({ kind: "app_attest", nonce: "other", token: "t" }) }), null);
});

test("if redaction fails, nothing uploads", async () => {
  const { provider, uploads, nonce } = await replay(), raw = await lens.capture();
  const failed = await shot(async () => { throw new Error("detector down"); });
  assert.equal(await sealProof({ riftId, nonce, before: await shot(), after: failed, now }), null);
  assert.equal(await sealProof({ riftId, nonce, before: raw, after: raw, now }), null, "raw frames never seal");
  const forged = { riftId, nonce: nonce.value, before: raw, after: raw, attestation: { kind: "placeholder", nonce: nonce.value, token: null } };
  assert.equal((await submitProof(provider, forged, randomUUID())).error.kind, "invalid");
  assert.deepEqual(uploads, []);
});

test("a phone that keeps up gets AR; slow frames, low battery, heat or an unknown reading fall back with reasons", () => {
  const ok = { frameMs: 33, battery: 0.8, charging: false, thermal: "nominal" };
  assert.deepEqual([gate(ok), gate({ ...ok, battery: 0.05, charging: true }).mode], [{ mode: "ar", reasons: [] }, "ar"]);
  assert.deepEqual(gate({ frameMs: 90, battery: 0.1, charging: false, thermal: "critical" }),
    { mode: "fallback", reasons: ["The camera is running slow", "The battery is low", "The phone is hot"] });
  assert.deepEqual(gate({ ...ok, frameMs: Number.NaN, battery: undefined }).reasons, ["The camera is running slow", "The battery is low"]);
});
