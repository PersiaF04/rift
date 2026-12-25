import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { createScriptedSpeechIn } from "../../apps/mobile/src/voice/ports.ts";
import { createVoiceSession } from "../../apps/mobile/src/voice/session.ts";

const fast = () => Promise.resolve();
const makeKeys = () => createKeyFactory(randomUUID);

test("hands-busy loop starts a Rift, runs 2-question Recall (with repeat alias), and submits answers", async () => {
  const spoken = [], submitted = [], base = createReplayProvider({ sleep: fast });
  const provider = { ...base, submitProof: (p, k) => (submitted.push(p), base.submitProof(p, k)) };
  const speechOut = { async speak(t) { spoken.push(t); }, stop() {} };
  const speechIn = createScriptedSpeechIn(["accept", "recall", "say again", "Cleared the desk", "Nothing left"]);
  const snap = await createVoiceSession({ provider, speechIn, speechOut, newKey: makeKeys() }).runHandsBusy();
  assert.equal(snap.phase, "idle"); assert.equal(snap.activeRift.id, "rift-desk");
  assert.deepEqual(submitted[0].recallAnswers, ["Cleared the desk", "Nothing left"]);
  assert.equal(snap.lastVerdict.status, "approved"); assert.match(spoken.at(-1), /Proof sealed\. 40 XP awarded\./);
  assert.deepEqual(snap.captions, spoken);
});

test("pause alias stops Recall without submitting, and fresh Recall after rejection uses a new key", async () => {
  const keys = [], base = createReplayProvider({ scenario: "rejected", sleep: fast });
  const provider = { ...base, submitProof: (p, k) => (keys.push(k), base.submitProof(p, k)) };
  const speechIn = createScriptedSpeechIn(["First", "pause", "Wiped desk", "All clear", "Retry 1", "Retry 2", "First", "hands busy off"]);
  const session = createVoiceSession({ provider, speechIn, newKey: makeKeys() });
  await session.startTopRift(); await session.acceptActive();
  assert.equal((await session.proveByRecall()).captions.at(-1), "Recall paused.");
  assert.equal(keys.length, 0);
  await session.proveByRecall(); await session.proveByRecall();
  assert.equal(keys.length, 2); assert.notEqual(keys[0], keys[1]);
  await session.setHandsBusy(true); assert.equal((await session.proveByRecall()).handsBusy, false);
});

test("rejected Recall proof can be appealed by voice in hands-busy mode", async () => {
  const speechIn = createScriptedSpeechIn(["accept", "done", "Wiped the desk", "All clear", "appeal"]);
  const snap = await createVoiceSession({ provider: createReplayProvider({ scenario: "rejected", sleep: fast }), speechIn, newKey: makeKeys() }).runHandsBusy();
  assert.equal(snap.lastVerdict.status, "rejected");
  assert.ok(snap.captions.some((c) => /Say appeal to challenge it\./.test(c)));
  assert.match(snap.captions.at(-1), /Appeal appeal-\d+ sent\./);
});
test("empty board, offline, and denied microphone reach designed states with captions", async () => {
  assert.equal((await createVoiceSession({ provider: createReplayProvider({ scenario: "empty", sleep: fast }), newKey: makeKeys() }).startTopRift()).phase, "empty");
  assert.equal((await createVoiceSession({ provider: createReplayProvider({ scenario: "offline", sleep: fast }), newKey: makeKeys() }).startTopRift()).phase, "offline");
  const snap = await createVoiceSession({ provider: createReplayProvider({ sleep: fast }), speechIn: createScriptedSpeechIn([{ ok: false, error: "denied" }]), newKey: makeKeys(), muted: true }).runHandsBusy();
  assert.equal(snap.phase, "error"); assert.match(snap.captions.at(-1), /Microphone is off/);
});
test("retrying acceptActive reuses the same idempotency key for that Rift", async () => {
  const seen = [], base = createReplayProvider({ sleep: fast });
  const session = createVoiceSession({ provider: { ...base, acceptRift: (id, k) => (seen.push(k), base.acceptRift(id, k)) }, newKey: makeKeys() });
  await session.startTopRift(); await session.acceptActive(); await session.acceptActive();
  assert.equal(seen.length, 2); assert.equal(seen[0], seen[1]);
});

test("hands-busy loop repeats the last line, hints on a navigate command, and stops on stop", async () => {
  const speechIn = createScriptedSpeechIn(["repeat", "home", "stop", "accept"]);
  const session = createVoiceSession({ provider: createReplayProvider({ sleep: fast }), speechIn, newKey: makeKeys() });
  const snap = await session.runHandsBusy();
  const [prompt, again, hint, off] = snap.captions;
  assert.equal(again, prompt);
  assert.equal(hint, "Say accept, recall, or stop.");
  assert.equal(off, "Hands-busy mode off.");
  assert.equal(snap.captions.length, 4); assert.equal(snap.accepted, false); assert.equal(snap.handsBusy, false);
});

test("Recall re-asks on silence, and an approved verdict ends the hands-busy loop", async () => {
  const speechIn = createScriptedSpeechIn(["accept", "recall", "  ", "Cleared the desk", "Nothing left", "appeal"]);
  const snap = await createVoiceSession({ provider: createReplayProvider({ sleep: fast }), speechIn, newKey: makeKeys() }).runHandsBusy();
  assert.deepEqual(snap.answers, ["Cleared the desk", "Nothing left"]);
  assert.equal(snap.lastVerdict.status, "approved");
  assert.ok(!snap.captions.some((c) => /Appeal/.test(c)), "the loop ended before the extra appeal");
});
