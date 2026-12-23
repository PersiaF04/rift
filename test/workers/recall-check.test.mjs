import { test } from "node:test";
import assert from "node:assert/strict";

import { createVendorGuard } from "../../services/workers/src/recall/guard.ts";
import { selectRecallProviders } from "../../services/workers/src/providers/replay.ts";
import {
  askRecallQuestions, createReplayRecallVendors, fallbackQuestions, judgeRecallAnswer,
} from "../../services/workers/src/recall/keeper.ts";

const ctx = { recallId: "r-1", bookTitle: "Deep Work", chapterNumber: 3, chapterTitle: "Rule 1" };
const answer = { recallId: "r-1", audio: new Uint8Array([1, 2]), mimeType: "audio/m4a" };
const qs = ["What is rule 1?", "Why does it matter?"];
const guard = (over = {}) => {
  const clock = { t: 0 };
  return Object.assign(createVendorGuard({ timeoutMs: 50, failureThreshold: 2, cooldownMs: 1000, now: () => clock.t, ...over }), { clock });
};
const deps = (vendors, over = {}) => ({ ...vendors, guards: { writer: guard(), stt: guard(), judge: guard() }, ...over });
const replay = (rec) => createReplayRecallVendors({ "r-1": rec });

test("the Keeper asks its two questions, trimmed", async () => {
  const res = await askRecallQuestions(deps(replay({ questions: [" What is rule 1? ", "Why does it matter?", "extra"] })), ctx);
  assert.deepEqual(res, { recallId: "r-1", questions: qs, source: "keeper" });
});

test("question vendor failure or a short list falls back to template questions", async () => {
  for (const rec of [{}, { questions: ["only one", "  "] }]) {
    const res = await askRecallQuestions(deps(replay(rec)), ctx);
    assert.equal(res.source, "fallback");
    assert.deepEqual(res.questions, fallbackQuestions(ctx));
    assert.match(res.questions[0], /chapter 3 \("Rule 1"\) of Deep Work/);
  }
});

test("a confident judged answer passes or fails", async () => {
  const pass = await judgeRecallAnswer(deps(replay({ transcript: "focus blocks", verdict: { verdict: "pass", confidence: 0.9 } })), ctx, qs, answer);
  assert.deepEqual(pass, { recallId: "r-1", outcome: "passed", reason: "judged" });
  const fail = await judgeRecallAnswer(deps(replay({ transcript: "no idea", verdict: { verdict: "fail", confidence: 0.95 } })), ctx, qs, answer);
  assert.deepEqual(fail, { recallId: "r-1", outcome: "failed", reason: "judged" });
});

test("silence fails without calling the judge; low confidence stays pending", async () => {
  let judged = 0;
  const v = replay({ transcript: "   " });
  const silent = await judgeRecallAnswer(deps({ ...v, judge: { async judge() { judged += 1; return { verdict: "pass", confidence: 1 }; } } }), ctx, qs, answer);
  assert.deepEqual(silent, { recallId: "r-1", outcome: "failed", reason: "no_answer" });
  assert.equal(judged, 0);
  const unsure = await judgeRecallAnswer(deps(replay({ transcript: "hm", verdict: { verdict: "fail", confidence: 0.4 } })), ctx, qs, answer);
  assert.deepEqual(unsure, { recallId: "r-1", outcome: "pending", reason: "low_confidence" });
});

test("vendor failure or timeout holds the check as pending, never failed", async () => {
  const sttDown = await judgeRecallAnswer(deps(replay({ verdict: { verdict: "fail", confidence: 1 } })), ctx, qs, answer);
  assert.deepEqual(sttDown, { recallId: "r-1", outcome: "pending", reason: "vendor_error" });
  const judgeDown = await judgeRecallAnswer(deps(replay({ transcript: "focus" })), ctx, qs, answer);
  assert.deepEqual(judgeDown, { recallId: "r-1", outcome: "pending", reason: "vendor_error" });
  const slow = { async judge(_i, signal) { return new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted")))); } };
  const timedOut = await judgeRecallAnswer(deps({ ...replay({ transcript: "focus" }), judge: slow }), ctx, qs, answer);
  assert.deepEqual(timedOut, { recallId: "r-1", outcome: "pending", reason: "timeout" });
});

test("an answer for another recall is refused", async () => {
  await assert.rejects(judgeRecallAnswer(deps(replay({})), ctx, qs, { ...answer, recallId: "r-2" }), /does not belong/);
});

test("breaker opens after repeated failures, then allows one half-open probe", async () => {
  const g = guard();
  let calls = 0;
  const boom = async () => { calls += 1; throw new Error("down"); };
  assert.equal((await g.run(boom)).reason, "vendor_error");
  assert.equal((await g.run(boom)).reason, "vendor_error");
  assert.equal(g.state(), "open");
  assert.deepEqual(await g.run(boom), { ok: false, reason: "circuit_open" });
  assert.equal(calls, 2);
  g.clock.t = 1000;
  assert.equal(g.state(), "half_open");
  let release;
  const probe = g.run(() => new Promise((r) => { release = r; }));
  assert.deepEqual(await g.run(async () => "x"), { ok: false, reason: "circuit_open" });
  release("ok");
  assert.deepEqual(await probe, { ok: true, value: "ok" });
  assert.equal(g.state(), "closed");
  g.clock.t = 2000;
  await g.run(boom); await g.run(boom);
  g.clock.t = 3000;
  assert.equal((await g.run(boom)).reason, "vendor_error");
  assert.equal(g.state(), "open");
});

test("malformed vendor output holds the check as pending/bad_output, never failed or thrown", async () => {
  const bad = (rec) => judgeRecallAnswer(deps(replay(rec)), ctx, qs, answer);
  assert.deepEqual(await bad({ transcript: 42 }), { recallId: "r-1", outcome: "pending", reason: "bad_output" });
  assert.equal((await bad({ transcript: "hi", verdict: { verdict: "maybe", confidence: 0.99 } })).reason, "bad_output");
  assert.equal((await bad({ transcript: "hi", verdict: { verdict: "pass", confidence: "high" } })).reason, "bad_output");
  assert.equal((await bad({ transcript: "hi", verdict: { verdict: "pass", confidence: NaN } })).reason, "low_confidence");
  assert.deepEqual(await bad({ transcript: "hi", verdict: { verdict: "fail", confidence: 0.9 } }), { recallId: "r-1", outcome: "failed", reason: "judged" });
  const q = await askRecallQuestions(deps(replay({ questions: "nope" })), ctx);
  assert.equal(q.source, "fallback");
});

test("a late closed-state call cannot clear the half-open probe", async () => {
  const g = guard();
  let lateRelease;
  const late = g.run(() => new Promise((r) => { lateRelease = r; }));
  const boom = async () => { throw new Error("down"); };
  await g.run(boom); await g.run(boom);
  g.clock.t = 1000;
  let release;
  const probe = g.run(() => new Promise((r) => { release = r; }));
  lateRelease("x"); await late;
  assert.deepEqual(await g.run(async () => "y"), { ok: false, reason: "circuit_open" });
  release("ok"); await probe;
});

test("selectRecallProviders defaults to replay, serves recordings, rejects unknown names", async () => {
  const v = selectRecallProviders(undefined, { "r-1": { transcript: "hello", verdict: { verdict: "pass", confidence: 0.9 } } });
  assert.deepEqual(await judgeRecallAnswer(deps(v), ctx, qs, answer), { recallId: "r-1", outcome: "passed", reason: "judged" });
  const miss = await judgeRecallAnswer(deps(selectRecallProviders("replay", {})), ctx, qs, answer);
  assert.deepEqual(miss, { recallId: "r-1", outcome: "pending", reason: "vendor_error" });
  assert.throws(() => selectRecallProviders("openai", {}), /Unknown RIFT_PROVIDERS "openai"; available: replay/);
});
