import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { acceptTutorial, scanDesk, sealTutorial } from "../../apps/mobile/src/flow/tutorial.ts";
import { isRedacted } from "../../apps/mobile/src/lens/redact.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const newKey = createKeyFactory(randomUUID);
const replay = (scenario = "normal") => createReplayProvider({ scenario, sleep: async () => {} });

test("scanDesk redacts the desk frame and reports view mode; missing surface or crash fails closed", async () => {
  const ok = await scanDesk(createReplayLens());
  assert.equal(ok.ok, true);
  assert.ok(isRedacted(ok.frame));
  assert.deepEqual(ok.lines, ["A desk is in view", "Hidden on this phone: face", "Lens view"]);
  const slow = createReplayLens({ readDevice: async () => ({ frameMs: 80, battery: 0.9, charging: false, thermal: "nominal" }) });
  assert.equal((await scanDesk(slow)).lines[2], "Flat view: The camera is running slow");
  assert.equal((await scanDesk(createReplayLens({ detect: async () => ({ regions: [] }) }))).ok, false);
  assert.deepEqual(await scanDesk(createReplayLens({ detect: async () => { throw new Error("down"); } })),
    { ok: false, note: "Redaction failed. Nothing was uploaded." });
});

test("accept and seal run through the Lens with client idempotency keys and replay on retry", async () => {
  const real = replay("normal"), accepts = [], uploads = [], lens = createReplayLens();
  const provider = {
    ...real,
    acceptRift: (id, key) => (accepts.push({ id, key }), real.acceptRift(id, key)),
    submitProof: (p, key) => (uploads.push({ p, key }), real.submitProof(p, key)),
  };
  const acceptKey = newKey(), sealKey = newKey();
  const accepted = await acceptTutorial(provider, lens, acceptKey, (await scanDesk(lens)).frame);
  assert.equal(accepted.ok, true);
  assert.deepEqual(accepts, [{ id: "rift-desk", key: acceptKey }]);
  const first = await sealTutorial(provider, lens, accepted.before, sealKey);
  const retry = await sealTutorial(provider, lens, accepted.before, sealKey);
  assert.equal(first.receipt.status, "pending_verification");
  assert.equal(retry.receipt.proofId, first.receipt.proofId);
  assert.deepEqual(uploads.map((u) => [u.p.riftId, u.key]), [["rift-desk", sealKey], ["rift-desk", sealKey]]);
});

test("if redaction fails or before is raw, nothing is uploaded", async () => {
  const real = replay("normal"), uploads = [], lens = createReplayLens();
  const provider = { ...real, submitProof: (p, k) => (uploads.push(p), real.submitProof(p, k)) };
  const broken = createReplayLens({ detect: async () => { throw new Error("model"); } });
  assert.equal((await acceptTutorial(provider, broken, newKey())).ok, false);
  assert.equal((await sealTutorial(provider, lens, await lens.capture(), newKey())).ok, false);
  const accepted = await acceptTutorial(provider, lens, newKey());
  assert.deepEqual(await sealTutorial(provider, broken, accepted.before, newKey()), { ok: false, note: "Redaction failed. Nothing was uploaded." });
  assert.deepEqual(uploads, []);
});

test("offline replay completes locally with no award; server outage stays retryable", async () => {
  const lens = createReplayLens(), offline = replay("offline"), outage = replay("error");
  const acc = await acceptTutorial(offline, lens, newKey());
  const seal = await sealTutorial(offline, lens, acc.before, newKey());
  assert.deepEqual([acc.ok, acc.offline, seal.ok, seal.offline], [true, true, true, true]);
  assert.match(seal.note, /Nothing is awarded until the server checks a proof/);
  assert.deepEqual(await acceptTutorial(outage, lens, newKey()), { ok: false, note: "That didn't save. Try again." });
  assert.deepEqual(await sealTutorial(outage, lens, acc.before, newKey()), { ok: false, note: "That didn't send. Try again." });
});

test("a failed seal send waits offline as a queued proof and asks for a retry on any other error", async () => {
  const real = replay("normal"), lens = createReplayLens();
  const before = (await acceptTutorial(real, lens, newKey())).before;
  const fail = (kind) => async () => ({ ok: false, error: { kind } });
  const offlineNonce = await sealTutorial({ ...real, getProofNonce: fail("offline") }, lens, before, newKey());
  assert.equal(offlineNonce.ok, true);
  assert.equal(offlineNonce.offline, true);
  const offlineSend = await sealTutorial({ ...real, submitProof: fail("offline") }, lens, before, newKey());
  assert.deepEqual(offlineSend, offlineNonce, "an offline send is the same outcome as an offline nonce");
  const retry = { ok: false, note: "That didn't send. Try again." };
  assert.deepEqual(await sealTutorial({ ...real, getProofNonce: fail("unavailable") }, lens, before, newKey()), retry);
  assert.deepEqual(await sealTutorial({ ...real, submitProof: fail("rate_limited") }, lens, before, newKey()), retry);
});
