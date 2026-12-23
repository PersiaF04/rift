import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { canSend, captureScreenshot, reportView, submitProblemReport } from "../../apps/mobile/src/feedback/report.ts";
import { isRedacted } from "../../apps/mobile/src/lens/redact.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const lens = createReplayLens();
function recordingProvider(scenario = "normal") {
  const real = createReplayProvider({ scenario, sleep: async () => {} }), sent = [];
  return { provider: { ...real, submitProblemReport: (r, k) => (sent.push(r), real.submitProblemReport(r, k)) }, sent };
}

test("captureScreenshot redacts on device and fails closed when capture or detection fails", async () => {
  const ok = await captureScreenshot(() => lens.capture(), lens.detect);
  assert.equal(ok.kind, "ready");
  assert.ok(isRedacted(ok.frame));
  assert.deepEqual(ok.hidden, ["face"]);
  assert.deepEqual(await captureScreenshot(() => lens.capture(), async () => { throw new Error("down"); }), { kind: "failed" });
  assert.deepEqual(await captureScreenshot(async () => { throw new Error("no frame"); }, lens.detect), { kind: "failed" });
});

test("submitProblemReport sends redacted screenshots idempotently and refuses unredacted frames", async () => {
  const { provider, sent } = recordingProvider(), shot = await captureScreenshot(() => lens.capture(), lens.detect), key = randomUUID();
  const first = await submitProblemReport(provider, { description: "  Lens froze  ", screen: "Lens", screenshot: shot.frame }, key);
  const retry = await submitProblemReport(provider, { description: "Lens froze", screen: "Lens", screenshot: shot.frame }, key);
  assert.equal(first.ok && first.value.hasScreenshot, true);
  assert.deepEqual(retry, first);
  assert.deepEqual([sent[0].description, sent[0].screenshotRef], ["Lens froze", shot.frame.id]);

  const raw = await lens.capture(), before = sent.length;
  assert.deepEqual(await submitProblemReport(provider, { description: "Raw", screenshot: raw }, randomUUID()),
    { ok: false, error: { kind: "invalid", message: "Unredacted screenshot" } });
  assert.equal(sent.length, before);
  assert.equal((await submitProblemReport(provider, { description: "   " }, randomUUID())).ok, false);
  assert.equal((await submitProblemReport(provider, { description: "Typo" }, randomUUID())).value.hasScreenshot, false);
});

test("canSend and reportView block send on failed redaction and cover every state", async () => {
  const shot = await captureScreenshot(() => lens.capture(), lens.detect), draft = { kind: "draft" };
  assert.deepEqual([canSend("", shot, draft), canSend("Bug", { kind: "capturing" }, draft), canSend("Bug", { kind: "failed" }, draft)], [false, false, false]);
  assert.deepEqual([canSend("Bug", { kind: "idle" }, draft), canSend("Bug", shot, draft)], [true, true]);
  assert.match(reportView({ kind: "failed" }, draft).shotNote, /Nothing was sent/);
  assert.equal(reportView({ kind: "failed" }, draft).shotAction, "Retry redaction");
  assert.match(reportView(shot, draft).shotNote, /hidden: face/);
  assert.equal(reportView(shot, { kind: "sending" }).busy, true);
  assert.match(reportView(shot, { kind: "failed", error: { kind: "offline" } }).note, /offline/);
  assert.equal(reportView(shot, { kind: "failed", error: { kind: "unavailable" } }).action, "Try again");
  assert.equal(reportView(shot, { kind: "sent", receipt: { reportId: "r1", hasScreenshot: true } }).title, "Report sent");
});

test("reportView gives every screenshot and report state its exact copy", () => {
  const draft = { kind: "draft" };
  const shots = [
    [{ kind: "idle" }, "No screenshot attached.", "Attach redacted screenshot"],
    [{ kind: "capturing" }, "Redacting screenshot on this phone.", undefined],
    [{ kind: "ready", frame: { id: "f" }, hidden: [] }, "Screenshot checked on this phone. Nothing private found.", "Remove screenshot"],
  ];
  for (const [shot, note, action] of shots) assert.deepEqual([reportView(shot, draft).shotNote, reportView(shot, draft).shotAction], [note, action], shot.kind);
  const idle = { kind: "idle" };
  const pick = ({ action, note, title, busy }) => ({ action, note, title, busy });
  assert.deepEqual(pick(reportView(idle, draft)), { action: "Send report", note: undefined, title: undefined, busy: undefined });
  assert.deepEqual(pick(reportView(idle, { kind: "failed", error: { kind: "invalid", message: "Describe the problem before sending." } })),
    { action: "Send report", note: "Describe the problem before sending.", title: undefined, busy: undefined });
  assert.deepEqual(pick(reportView(idle, { kind: "failed", error: { kind: "offline" } })),
    { action: "Send report again", note: "You're offline. Your report didn't send.", title: undefined, busy: undefined });
  assert.deepEqual(pick(reportView(idle, { kind: "sent", receipt: { reportId: "r1", hasScreenshot: false } })),
    { action: undefined, note: "Sent without a screenshot.", title: "Report sent", busy: undefined });
});
