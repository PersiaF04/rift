import { test } from "node:test";
import assert from "node:assert/strict";

import { buildAuditQueue, failureRate, sampleForAudit, toAuditRow } from "../../apps/mobile/src/audit/sample.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const record = (id, redactionVerdict = "passed", regions = []) => ({ id, redactionVerdict, regions, ts: "2026-12-05T09:00:00Z" });
const many = Array.from({ length: 2000 }, (_, i) => record(`proof-${i}`));
const ids = (records) => records.map((r) => r.id);
const GOLDEN = ["proof-2", "proof-6", "proof-7", "proof-9"];

test("sampling at a fixed seed picks the same subset every run, in any order", () => {
  const first = ids(sampleForAudit(many, 0.1, 42));
  assert.deepEqual(ids(sampleForAudit(many, 0.1, 42)), first);
  assert.deepEqual(ids(sampleForAudit([...many].reverse(), 0.1, 42)).sort(), [...first].sort());
  assert.deepEqual(ids(sampleForAudit(many.slice(0, 12), 0.25, 42)), GOLDEN);
});

test("the sample size tracks the rate and another seed picks another subset", () => {
  const sampled = sampleForAudit(many, 0.1, 42);
  assert.ok(sampled.length > 150 && sampled.length < 250, `sampled ${sampled.length} of 2000`);
  assert.notDeepEqual(ids(sampleForAudit(many, 0.1, 7)), ids(sampled));
  assert.deepEqual(sampleForAudit(many, 0), []);
  assert.equal(sampleForAudit(many, 1).length, many.length);
});

test("a rate outside 0..1 fails loudly", () => {
  for (const rate of [-0.1, 1.5, Number.NaN]) assert.throws(() => sampleForAudit(many, rate), RangeError);
});

test("failure rate is failed over total, and null with nothing to measure", () => {
  const records = [record("a", "failed"), record("b"), record("c"), record("d", "failed"), record("e")];
  assert.equal(failureRate(records), 2 / 5);
  assert.equal(failureRate(records.filter((r) => r.redactionVerdict === "passed")), 0);
  assert.equal(failureRate([record("x", "failed")]), 1);
  assert.equal(failureRate([]), null);
});

test("an audit row carries redaction metadata only, never frame or image data", () => {
  const regions = [{ kind: "face", x: 1, y: 2, width: 3, height: 4 }, { kind: "face", x: 5, y: 6, width: 7, height: 8 }, { kind: "text", x: 0, y: 0, width: 9, height: 9 }];
  const leaky = { ...record("proof-1", "passed", regions), frame: new Uint8Array(4), imageUri: "file:///frame.jpg", pixels: [0] };
  const row = toAuditRow(leaky);
  assert.deepEqual(row, { proofId: "proof-1", verdict: "passed", regionCount: 3, regionKinds: { face: 2, text: 1 }, ts: leaky.ts });
  assert.ok(!/frame|image|pixel|uri|data/i.test(JSON.stringify(row)));
});

test("replay exposes the audit queue as local-only provider state", async () => {
  const provider = createReplayProvider({ sleep: () => Promise.resolve(), auditRate: 1 });
  const queue = await provider.auditQueue();
  assert.ok(queue.ok);
  assert.equal(queue.value.delivery, "local_only");
  assert.equal(queue.value.failureRate, 1 / 4);
  assert.equal(queue.value.rows.length, 4);
  assert.deepEqual(buildAuditQueue([]), { delivery: "local_only", rate: 0.05, failureRate: null, rows: [] });
});
