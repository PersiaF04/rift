import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DELETE_CONFIRM_PHRASE, afterDelete, afterExport, canConfirmDelete,
  clampProgress, dataSummaryLines, deleteView, exportView,
} from "../../apps/mobile/src/privacy/data.ts";

test("dataSummaryLines spells out stored data and the unredacted-frames guarantee", () => {
  const lines = dataSummaryLines({ profile: "Rank E, 120 XP", redactedProofCount: 4, householdName: "Flat 3", auditRowCount: 2 });
  assert.match(lines[0], /Rank E, 120 XP/);
  assert.match(lines[1], /4 redacted.*never leave this phone/);
  assert.equal(lines[2], "Household: Flat 3");
  assert.match(lines[3], /2 \(metadata only\)/);
  assert.equal(dataSummaryLines({ profile: "Rank E", redactedProofCount: 0, auditRowCount: 0 })[2], "Household: none");
});

test("export state tracks clamped progress, ready receipt, offline and retryable errors", () => {
  assert.equal(exportView({ kind: "idle" }).action, "Export my data");
  assert.deepEqual([clampProgress(-5), clampProgress(140)], [0, 100]);
  const busy = exportView({ kind: "exporting", progress: 42.4 });
  assert.equal(busy.busy, true);
  assert.match(busy.action, /42%/);
  const ready = exportView(afterExport({ ok: true, value: { exportId: "exp-1", expiresAt: "2026-12-28T00:00:00Z", formats: ["json", "images"] } }));
  assert.equal(ready.title, "Export ready");
  assert.match(ready.note, /json \+ images.*exp-1.*2026-12-28/);
  assert.equal(ready.action, undefined);
  assert.match(exportView(afterExport({ ok: false, error: { kind: "offline" } })).note, /offline/);
  assert.equal(exportView(afterExport({ ok: false, error: { kind: "unavailable" } })).action, "Try again");
});

test("typed delete confirmation requires the exact confirmation phrase", () => {
  for (const bad of ["", "delete", "DEL", "DELETE NOW"]) assert.equal(canConfirmDelete(bad), false);
  for (const ok of [DELETE_CONFIRM_PHRASE, `  ${DELETE_CONFIRM_PHRASE}  `]) assert.equal(canConfirmDelete(ok), true);
});

test("delete state schedules 30-day hard delete with audit tombstones and handles failures", () => {
  assert.equal(deleteView({ kind: "closed" }).action, "Delete account");
  assert.match(deleteView({ kind: "confirming", typed: "" }).title, /Type DELETE to confirm/);
  assert.equal(deleteView({ kind: "deleting" }).busy, true);
  const done = deleteView(afterDelete({ ok: true, value: { scheduledAt: "2026-12-21T00:00:00Z", hardDeleteBy: "2027-01-20T00:00:00Z" } }, "DELETE"));
  assert.equal(done.title, "Deletion scheduled");
  assert.match(done.note, /2027-01-20.*tombstones/);
  assert.equal(done.action, undefined);
  assert.match(deleteView(afterDelete({ ok: false, error: { kind: "offline" } }, "DELETE")).note, /offline/);
  assert.equal(deleteView(afterDelete({ ok: false, error: { kind: "unavailable" } }, "DELETE")).action, "Try again");
});
