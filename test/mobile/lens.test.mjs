import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { gate } from "../../apps/mobile/src/lens/gates.ts";
import { sealProof, submitProof } from "../../apps/mobile/src/lens/proof.ts";
import { isRedacted, MAX_RECEIPT_REGIONS, redact, redactionReceipt } from "../../apps/mobile/src/lens/redact.ts";
import { toAuditRow } from "../../apps/mobile/src/audit/sample.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const now = new Date(), lens = createReplayLens(), riftId = "rift-desk", scene = (regions) => async () => ({ surface: "desk", regions });
const px = (f, x, y) => [...f.rgba.slice((y * f.width + x) * 4, (y * f.width + x) * 4 + 4)];
function regionStats(f, b) {
  const ch = [0, 1, 2, 3].map(() => []);
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) px(f, x, y).forEach((v, i) => ch[i].push(v));
  return ch.map((vs) => {
    const mean = vs.reduce((a, b) => a + b, 0) / vs.length;
    return { mean, variance: vs.reduce((a, v) => a + (v - mean) ** 2, 0) / vs.length };
  });
}
const shot = async (detect = lens.detect) => (await redact(await lens.capture(), detect))?.frame ?? null;
async function replay() { // a replay provider that records every upload, and a nonce it issued
  const real = createReplayProvider({ sleep: async () => {} }), uploads = [], submitProof = (p, k) => (uploads.push(p), real.submitProof(p, k));
  return { provider: { ...real, submitProof }, uploads, nonce: (await real.getProofNonce(riftId)).value };
}

test("face and document regions are solid-filled with zero variance and a shifted mean; rest and input untouched", async () => {
  const raw = await lens.capture(), scan = await redact(raw, lens.detect), face = scan.redacted[0].box;
  assert.ok(isRedacted(scan.frame) && !isRedacted(raw));
  assert.equal(scan.surface, "desk");
  assert.equal(scan.confidence, 0.92);
  const [before, after] = [regionStats(raw, face), regionStats(scan.frame, face)];
  assert.ok(before.every((c) => c.variance > 0));
  assert.deepEqual(after.map((c) => c.variance), [0, 0, 0, 0], "redacted face region has zero variance");
  assert.ok(after.every((c, i) => c.mean !== before[i].mean), "redacted face mean differs from original");
  assert.deepEqual([px(scan.frame, 40, 30), px(scan.frame, 7, 7)], [px(raw, 40, 30), px(raw, 7, 7)]);
  const docBox = { x: 30, y: 12, w: 14, h: 10 }, doc = await redact(raw, scene([{ kind: "document", box: docBox }]));
  const [docBefore, docAfter] = [regionStats(raw, docBox), regionStats(doc.frame, docBox)];
  assert.deepEqual(docAfter.map((c) => c.variance), [0, 0, 0, 0], "redacted document region has zero variance");
  assert.ok(docAfter.every((c, i) => c.mean !== docBefore[i].mean), "redacted document mean differs from original");
  assert.ok(isRedacted((await redact(raw, scene([]))).frame), "a frame with nothing private still passes the gate");
});

test("text regions (whiteboards, notes, labels) are solid-filled like documents, and the audit counts the same kind", async () => {
  const raw = await lens.capture(), textBox = { x: 30, y: 12, w: 14, h: 10 };
  const scan = await redact(raw, scene([{ kind: "text", box: textBox }]));
  assert.ok(scan && isRedacted(scan.frame), "a text region is a known kind, so the frame passes the gate");
  const [before, after] = [regionStats(raw, textBox), regionStats(scan.frame, textBox)];
  assert.ok(before.every((c) => c.variance > 0));
  assert.deepEqual(after.map((c) => c.variance), [0, 0, 0, 0], "redacted text region has zero variance");
  assert.deepEqual(px(scan.frame, textBox.x, textBox.y), [0, 0, 0, 255], "text gets the opaque fill, not a mosaic");
  assert.deepEqual(px(scan.frame, 7, 7), px(raw, 7, 7), "pixels outside the text region are untouched");
  const row = toAuditRow({ id: "p1", redactionVerdict: "passed", ts: now.toISOString(),
    regions: scan.redacted.map(({ kind, box }) => ({ kind, x: box.x, y: box.y, width: box.w, height: box.h })) });
  assert.deepEqual(row.regionKinds, { text: 1 });
});

test("screens stay mosaicked into blocks, and an overlapping face still solid-fills", async () => {
  const raw = await lens.capture(), screenBox = { x: 4, y: 4, w: 24, h: 24 }, faceBox = { x: 8, y: 8, w: 12, h: 12 };
  const screenOnly = await redact(raw, scene([{ kind: "screen", box: screenBox }]));
  assert.deepEqual(px(screenOnly.frame, 4, 4), px(screenOnly.frame, 6, 6), "one mosaic block is one colour");
  assert.notDeepEqual(px(raw, 4, 4), px(raw, 6, 6));
  assert.ok(regionStats(screenOnly.frame, screenBox).some((c) => c.variance > 0), "mosaic keeps distinct blocks");
  const overlap = await redact(raw, scene([{ kind: "face", box: faceBox }, { kind: "screen", box: screenBox }]));
  assert.deepEqual(regionStats(overlap.frame, faceBox).map((c) => c.variance), [0, 0, 0, 0]);
});

test("redaction fails closed: a detector error, a bad region or a bad buffer returns null", async () => {
  const raw = await lens.capture(), bad = (box) => scene([{ kind: "screen", box }]);
  assert.equal(await redact(raw, async () => { throw new Error("model crashed"); }), null);
  for (const w of [Number.NaN, 0]) assert.equal(await redact(raw, bad({ x: 1, y: 1, w, h: 4 })), null);
  assert.equal(await redact(raw, scene([{ kind: "unknown", box: { x: 1, y: 1, w: 4, h: 4 } }])), null);
  assert.equal(await redact({ ...raw, rgba: raw.rgba.slice(4) }, lens.detect), null);
});

test("redacted frames seal only in order, inside the nonce's life, with a matching attestation, and upload in replay", async () => {
  const { provider, uploads, nonce } = await replay(), [before, after] = [await shot(), await shot()];
  const proof = await sealProof({ riftId, nonce, before, after, now });
  assert.deepEqual(proof.attestation, { kind: "placeholder", nonce: nonce.value, token: null });
  assert.equal((await submitProof(provider, proof, randomUUID())).value.status, "pending_verification");
  assert.deepEqual(uploads.map((u) => [u.nonce, u.beforeRef, u.afterRef]), [[nonce.value, before.id, after.id]]);
  assert.deepEqual(uploads[0].redaction, { verdict: "passed", regionCount: 2 }, "the upload carries the receipt for both frames (one face each)");
  assert.equal(redactionReceipt(before, await lens.capture()), null, "a raw frame never gets a receipt");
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

test("a receipt counts regions across frames, reports zero for clean frames and saturates at intake's ceiling", async () => {
  const raw = await lens.capture(), box = (i) => ({ x: (i % 8) * 4, y: Math.floor(i / 8) * 4, w: 2, h: 2 });
  const clean = (await redact(raw, scene([]))).frame, dense = (await redact(raw, scene(Array.from({ length: 40 }, (_, i) => ({ kind: "text", box: box(i) }))))).frame;
  assert.deepEqual(redactionReceipt(clean, clean), { verdict: "passed", regionCount: 0 });
  assert.deepEqual(redactionReceipt(clean, dense), { verdict: "passed", regionCount: 40 });
  assert.deepEqual(redactionReceipt(dense, dense), { verdict: "passed", regionCount: MAX_RECEIPT_REGIONS }, "80 regions would make intake refuse a proof that redacted fine");
});
