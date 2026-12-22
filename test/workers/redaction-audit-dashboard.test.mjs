import { test } from "node:test";
import assert from "node:assert/strict";

import {
  AUDIT_METRICS_SQL,
  buildAuditDashboard,
  computeAuditMetrics,
  evaluateAlertStatus,
} from "../../services/workers/src/audit/dashboard.ts";
import {
  createMemoryAuditStore,
  createRedactionAuditWorker,
} from "../../services/workers/src/audit/worker.ts";

const row = (proofId, verdict, ts, regionKinds = {}) => {
  const regionCount = Object.values(regionKinds).reduce((a, b) => a + b, 0);
  return { proofId, verdict, regionCount, regionKinds, ts };
};

test("empty window reports null failureRate and no_data, never fake 0%", () => {
  const m = computeAuditMetrics([]);
  assert.equal(m.total, 0);
  assert.equal(m.failureRate, null);
  assert.equal(m.avgRegionsPerProof, null);
  assert.equal(m.status, "no_data");
  assert.deepEqual(m.buckets, []);
});

test("evaluateAlertStatus grades ok, warn, alert and rejects invalid thresholds", () => {
  assert.equal(evaluateAlertStatus(0.01, 0.02, 0.05), "ok");
  assert.equal(evaluateAlertStatus(0.02, 0.02, 0.05), "warn");
  assert.equal(evaluateAlertStatus(0.05, 0.02, 0.05), "alert");
  assert.throws(() => evaluateAlertStatus(0.01, 0.1, 0.05), RangeError);
  assert.throws(() => evaluateAlertStatus(0.01, -0.01, 0.05), RangeError);
});

test("computeAuditMetrics aggregates failure rate, region totals and sorted UTC buckets", () => {
  const rows = [
    row("p-3", "passed", "2026-12-06T10:45:00Z", { screen: 1, text: 2 }),
    row("p-1", "passed", "2026-12-06T09:10:00Z", { face: 1 }),
    row("p-2", "failed", "2026-12-06T09:50:00Z", { document: 1 }),
  ];
  const m = computeAuditMetrics(rows, { bucket: "hour" });
  assert.equal(m.total, 3);
  assert.equal(m.passed, 2);
  assert.equal(m.failed, 1);
  assert.equal(m.failureRate, 1 / 3);
  assert.equal(m.status, "alert");
  assert.deepEqual(m.regionTotals, { face: 1, text: 2, screen: 1, document: 1 });
  assert.equal(m.avgRegionsPerProof, 5 / 3);
  assert.deepEqual(m.buckets, [
    { bucketStart: "2026-12-06T09:00:00.000Z", total: 2, passed: 1, failed: 1, failureRate: 0.5 },
    { bucketStart: "2026-12-06T10:00:00.000Z", total: 1, passed: 1, failed: 0, failureRate: 0 },
  ]);
});

test("worker -> memory store -> dashboard end-to-end and read-only SQL", async () => {
  const store = createMemoryAuditStore();
  const pending = [{
    messageId: "m-1",
    rows: [
      row("p-1", "passed", "2026-12-06T09:10:00Z", { face: 2 }),
      row("p-2", "passed", "2026-12-06T09:20:00Z", { text: 1 }),
    ],
  }];
  const worker = createRedactionAuditWorker({
    store,
    queue: { poll: async () => pending.shift() ?? null, ack: async () => {}, nack: async () => {} },
  });
  await worker.tick();

  const dash = await buildAuditDashboard(store, {
    from: new Date("2026-12-06T00:00:00Z"),
    to: new Date("2026-12-06T23:59:59Z"),
    bucket: "day",
  });
  assert.equal(dash.status, "ok");
  assert.equal(dash.failureRate, 0);
  assert.equal(dash.buckets.length, 1);
  assert.match(AUDIT_METRICS_SQL, /^SELECT\b/i);
  assert.doesNotMatch(AUDIT_METRICS_SQL, /\b(INSERT|UPDATE|DELETE|DROP|frame|image)\b/i);
});
