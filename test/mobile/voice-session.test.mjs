import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { createScriptedSpeechIn } from "../../apps/mobile/src/voice/ports.ts";
import { createVoiceSession } from "../../apps/mobile/src/voice/session.ts";

const fast = () => Promise.resolve();
const makeKeys = () => createKeyFactory(randomUUID);

test("hands-busy loop starts a Rift, runs 2-question Recall (with repeat), and speaks the approved verdict", async () => {
  const spoken = [];
  const speechOut = { async speak(t) { spoken.push(t); }, stop() {} };
  const speechIn = createScriptedSpeechIn(["accept", "recall", "repeat", "Cleared the desk", "Nothing left"]);
  const session = createVoiceSession({ provider: createReplayProvider({ sleep: fast }), speechIn, speechOut, newKey: makeKeys() });
  const snap = await session.runHandsBusy();
  assert.equal(snap.phase, "idle");
  assert.equal(snap.activeRift.id, "rift-desk");
  assert.equal(snap.answers.length, 2);
  assert.equal(snap.lastVerdict.status, "approved");
  assert.match(spoken.at(-1), /Proof sealed\. 40 XP awarded\./);
  assert.deepEqual(snap.captions, spoken);
});

test("rejected Recall proof can be appealed by voice in hands-busy mode", async () => {
  const speechIn = createScriptedSpeechIn(["accept", "done", "Wiped the desk", "All clear", "appeal"]);
  const session = createVoiceSession({ provider: createReplayProvider({ scenario: "rejected", sleep: fast }), speechIn, newKey: makeKeys() });
  const snap = await session.runHandsBusy();
  assert.equal(snap.lastVerdict.status, "rejected");
  assert.ok(snap.captions.some((c) => /Say appeal to challenge it\./.test(c)));
  assert.match(snap.captions.at(-1), /Appeal appeal-\d+ sent\./);
});

test("empty board, offline, and denied microphone reach designed states with captions", async () => {
  assert.equal((await createVoiceSession({ provider: createReplayProvider({ scenario: "empty", sleep: fast }), newKey: makeKeys() }).startTopRift()).phase, "empty");
  assert.equal((await createVoiceSession({ provider: createReplayProvider({ scenario: "offline", sleep: fast }), newKey: makeKeys() }).startTopRift()).phase, "offline");
  const denied = createVoiceSession({ provider: createReplayProvider({ sleep: fast }), speechIn: createScriptedSpeechIn([{ ok: false, error: "denied" }]), newKey: makeKeys(), muted: true });
  const snap = await denied.runHandsBusy();
  assert.equal(snap.phase, "error");
  assert.match(snap.captions.at(-1), /Microphone is off/);
});

test("retrying acceptActive reuses the same idempotency key for that Rift", async () => {
  const seen = [], base = createReplayProvider({ sleep: fast });
  const session = createVoiceSession({ provider: { ...base, acceptRift: (id, k) => (seen.push(k), base.acceptRift(id, k)) }, newKey: makeKeys() });
  await session.startTopRift(); await session.acceptActive(); await session.acceptActive();
  assert.equal(seen.length, 2); assert.equal(seen[0], seen[1]);
});
