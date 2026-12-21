import { test } from "node:test";
import assert from "node:assert/strict";

import { describeRow } from "../../apps/mobile/src/ui/row.ts";

test("ready row joins title, subtitle and trailing label for screen readers", () => {
  const row = describeRow({ title: "Kitchen sink", subtitle: "Due tonight", trailingLabel: "25 XP", interactive: true });
  assert.equal(row.label, "Kitchen sink. Due tonight. 25 XP");
  assert.equal(row.interactive, true);
  assert.equal(row.role, "text");
  assert.equal(row.borderWeight, "thin");
  assert.equal(row.statusText, undefined);
});

test("loading row spells out Loading and disables row interaction", () => {
  const row = describeRow({ title: "Kitchen sink", status: "loading", interactive: true });
  assert.equal(row.statusText, "Loading");
  assert.equal(row.label, "Kitchen sink, loading");
  assert.equal(row.interactive, false);
  assert.equal(row.role, "text");
});

test("error row raises an alert role, thick border and fallback message", () => {
  const row = describeRow({ title: "Kitchen sink", status: "error", interactive: true });
  assert.equal(row.statusText, "Error");
  assert.equal(row.detail, "Couldn't load this item.");
  assert.equal(row.role, "alert");
  assert.equal(row.borderWeight, "thick");
  assert.equal(row.interactive, false);
});

test("error row keeps a custom failure message when provided", () => {
  const row = describeRow({ title: "Kitchen sink", subtitle: "Offline cache expired.", status: "error" });
  assert.equal(row.detail, "Offline cache expired.");
  assert.equal(row.label, "Kitchen sink, error. Offline cache expired.");
});
