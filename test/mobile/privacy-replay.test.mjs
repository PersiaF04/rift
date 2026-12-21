import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { createReplayPrivacyActions, loadPrivacySummary } from "../../apps/mobile/src/privacy/replay.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const instant = () => Promise.resolve();
const fixedNow = () => new Date("2026-12-21T00:00:00Z");
const makeKey = () => {
  let n = 0;
  return createKeyFactory(() => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`);
};

test("loadPrivacySummary reads status, household and audit rows from the provider", async () => {
  const provider = createReplayProvider({ auditRate: 1, sleep: instant });
  const res = await loadPrivacySummary(provider);
  assert.equal(res.ok, true);
  assert.deepEqual(res.value, { profile: "Rank E, 120 XP", redactedProofCount: 3, householdName: "Flat 3", auditRowCount: 4 });
  const empty = await loadPrivacySummary(createReplayProvider({ scenario: "empty", auditRate: 0, sleep: instant }));
  assert.equal(empty.ok, true);
  assert.equal(empty.value.householdName, undefined);
  assert.equal(empty.value.auditRowCount, 0);
  const offline = await loadPrivacySummary(createReplayProvider({ scenario: "offline", sleep: instant }));
  assert.deepEqual(offline, { ok: false, error: { kind: "offline" } });
});

test("replay privacy export is idempotent on client key and returns JSON + images", async () => {
  const newKey = makeKey();
  const actions = createReplayPrivacyActions({ now: fixedNow, sleep: instant });
  const k1 = newKey();
  const first = await actions.exportData(k1);
  const retry = await actions.exportData(k1);
  const second = await actions.exportData(newKey());
  assert.deepEqual(retry, first);
  assert.equal(first.ok, true);
  assert.deepEqual(first.value, { exportId: "export-1", expiresAt: "2026-12-28T00:00:00.000Z", formats: ["json", "images"] });
  assert.equal(second.ok && second.value.exportId, "export-2");
});

test("replay account deletion is idempotent, schedules 30-day hard delete, and honours scenarios", async () => {
  const newKey = makeKey();
  const actions = createReplayPrivacyActions({ now: fixedNow, sleep: instant });
  const k1 = newKey();
  const first = await actions.deleteAccount(k1);
  assert.deepEqual(await actions.deleteAccount(k1), first);
  assert.deepEqual(first, { ok: true, value: { scheduledAt: "2026-12-21T00:00:00.000Z", hardDeleteBy: "2027-01-20T00:00:00.000Z" } });
  const offline = await createReplayPrivacyActions({ scenario: "offline", sleep: instant }).deleteAccount(newKey());
  assert.deepEqual(offline, { ok: false, error: { kind: "offline" } });
  const err = await createReplayPrivacyActions({ scenario: "error", sleep: instant }).exportData(newKey());
  assert.deepEqual(err, { ok: false, error: { kind: "unavailable" } });
});
