import { test } from "node:test";
import assert from "node:assert/strict";

import { copyFor, route } from "../../apps/mobile/src/navigation/routes.ts";
import { linking } from "../../apps/mobile/src/navigation/linking.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const now = () => new Date("2026-12-21T00:00:00Z");
const replay = (scenario, opts = {}) => createReplayProvider({ scenario, now, sleep: async () => {}, ...opts });
const key = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("S24 Privacy is a registered route with a deep link and designed states", () => {
  assert.equal(route("Privacy").id, "S24");
  assert.equal(route("Privacy").primary.label, "Export my data");
  assert.equal(linking.config.screens.Privacy.path, "privacy");
  assert.match(copyFor("Privacy").offline.body, /Nothing was changed/);
  assert.equal(copyFor("Privacy").error.action, "Try again");
});

test("the Privacy loader lists what RIFT holds from the provider, and reaches offline and error", async () => {
  const lens = createReplayLens();
  const ready = await loadScreen("Privacy", replay("normal", { auditRate: 1 }), lens);
  assert.equal(ready.kind, "ready");
  assert.equal(ready.data.lines[0], "Profile: @persia, Rank E");
  assert.match(ready.data.lines[1], /^Proofs: \d+ redacted/);
  assert.match(ready.data.lines[3], /^Redaction audit rows: [1-9]\d* \(metadata only\)$/);
  const empty = await loadScreen("Privacy", replay("empty", { auditRate: 0 }), lens);
  assert.deepEqual(empty.data.lines.slice(2), ["Household: none", "Redaction audit rows: 0 (metadata only)"]);
  assert.equal(empty.data.lines[0], "Profile: none");
  assert.deepEqual(await loadScreen("Privacy", replay("offline"), lens), { kind: "offline" });
  assert.deepEqual(await loadScreen("Privacy", replay("error"), lens), { kind: "error", retryable: true });
});

test("replay export is idempotent on the client key and expires in 7 days", async () => {
  const p = replay("normal");
  const first = await p.exportData(key(1));
  assert.deepEqual(await p.exportData(key(1)), first);
  assert.deepEqual(first.value.formats, ["json", "images"]);
  assert.equal(first.value.expiresAt, "2026-12-28T00:00:00.000Z");
  const second = await p.exportData(key(2));
  assert.notEqual(second.value.exportId, first.value.exportId);
});

test("replay deletion schedules a 30-day hard delete once per key and honours failures", async () => {
  const p = replay("normal");
  const first = await p.deleteAccount(key(1));
  assert.deepEqual(first, { ok: true, value: { scheduledAt: "2026-12-21T00:00:00.000Z", hardDeleteBy: "2027-01-20T00:00:00.000Z" } });
  assert.deepEqual(await p.deleteAccount(key(1)), first);
  assert.deepEqual(await replay("offline").deleteAccount(key(3)), { ok: false, error: { kind: "offline" } });
  assert.deepEqual(await replay("error").exportData(key(4)), { ok: false, error: { kind: "unavailable" } });
});
