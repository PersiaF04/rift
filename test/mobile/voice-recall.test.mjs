import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { applyOutcome, fromPermission, initialHandsBusy, MAX_NOISY_RETRIES, sayCaption } from "../../apps/mobile/src/voice/handsBusy.ts";
import { createReplayVoice } from "../../apps/mobile/src/voice/ports.ts";
import { canSubmitRecall, defaultRecallPrompt, recordRecallAnswer, startRecall, submitRecallProof, verdictSpeech } from "../../apps/mobile/src/voice/recall.ts";

const makeKey = createKeyFactory(() => "11111111-2222-4333-8444-555555555555");

test("spoken Recall asks 2 questions, allows typed edits, and submits idempotently", async () => {
  const prompt = defaultRecallPrompt("rift-desk");
  assert.equal(prompt.questions.length, 2);
  let s = startRecall();
  assert.equal(canSubmitRecall(s), false);
  s = recordRecallAnswer(s, "Idempotency keys prevent double awards");
  assert.equal(s.kind, "asking");
  assert.equal(s.index, 1);
  s = recordRecallAnswer(s, "Enforce unique constraint in the same transaction");
  assert.equal(s.kind, "review");
  s = recordRecallAnswer(s, "Use unique constraint in one SQL transaction", 1);
  assert.equal(s.answers[1], "Use unique constraint in one SQL transaction");
  const provider = createReplayProvider({ sleep: async () => {} });
  const key = makeKey();
  const first = await submitRecallProof(provider, prompt.riftId, s, key);
  const retry = await submitRecallProof(provider, prompt.riftId, s, key);
  assert.equal(first.kind, "submitted");
  assert.deepEqual(first.receipt, retry.receipt);
});

test("offline Recall submit fails cleanly without losing recorded answers", async () => {
  const s = recordRecallAnswer(recordRecallAnswer(startRecall(), "Answer one"), "Answer two");
  const offline = createReplayProvider({ scenario: "offline", sleep: async () => {} });
  const res = await submitRecallProof(offline, "rift-desk", s, makeKey());
  assert.equal(res.kind, "failed");
  assert.equal(res.error.kind, "offline");
  assert.deepEqual(res.answers, ["Answer one", "Answer two"]);
  assert.equal(canSubmitRecall(res), true);
});

test("verdictSpeech reads approved, rank-up, rejected and pending verdicts plainly", () => {
  assert.match(verdictSpeech({ proofId: "p1", status: "approved", xpAwarded: 40 }), /40 XP/);
  assert.match(verdictSpeech({ proofId: "p1", status: "approved", xpAwarded: 80, rankUp: "D" }), /Rank D/);
  assert.match(verdictSpeech({ proofId: "p1", status: "rejected", reason: "Blurry", appealable: true }), /Appeal/);
  assert.match(verdictSpeech({ proofId: "p1", status: "pending_verification", estimateSeconds: 18 }), /18 seconds/);
  assert.match(verdictSpeech({ proofId: "p1", status: "pending_verification" }), /safe/i);
});

test("hands-busy reducer caps noisy retries, gates commits, handles failures and respects mute", async () => {
  let st = fromPermission("granted");
  for (let i = 0; i < MAX_NOISY_RETRIES; i++) st = applyOutcome(st, "Home", { kind: "noisy", confidence: 0.4 }).state;
  assert.equal(st.phase, "paused");
  st = fromPermission("granted");
  const ask = applyOutcome(st, "ProofCapture", { kind: "heard", transcript: "Seal proof", confidence: 0.96 });
  assert.equal(ask.execute, undefined);
  assert.equal(ask.state.phase, "confirming");
  assert.equal(applyOutcome(ask.state, "ProofCapture", { kind: "heard", transcript: "Yes", confidence: 0.95 }).execute, "primary");
  assert.equal(applyOutcome(st, "Home", { kind: "offline" }).state.phase, "offline");
  assert.equal(applyOutcome(st, "Home", { kind: "interrupted" }).state.phase, "paused");
  assert.equal(fromPermission("denied").phase, "denied");
  assert.equal(fromPermission("restricted").phase, "restricted");
  const spoken = [];
  const muted = await sayCaption(createReplayVoice({ spoken }), initialHandsBusy(true), "Proof sealed.");
  assert.equal(muted.caption, "Proof sealed.");
  assert.deepEqual(spoken, []);
});
