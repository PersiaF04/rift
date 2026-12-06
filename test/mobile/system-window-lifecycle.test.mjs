import { test } from "node:test";
import assert from "node:assert/strict";

import { nextWindowState } from "../../apps/mobile/src/system-window/lifecycle.ts";

const run = (events, from = "hidden") => events.reduce(nextWindowState, from);

test("a window enters, idles, dismisses and hides", () => {
  assert.equal(run(["show"]), "enter");
  assert.equal(run(["show", "settled"]), "idle");
  assert.equal(run(["show", "settled", "hide"]), "dismiss");
  assert.equal(run(["show", "settled", "hide", "settled"]), "hidden");
});

test("hiding mid-enter dismisses and showing mid-dismiss re-enters", () => {
  assert.equal(run(["show", "hide"]), "dismiss");
  assert.equal(run(["show", "hide", "show"]), "enter");
});

test("repeated or stray events leave the state alone", () => {
  assert.equal(run(["hide"]), "hidden");
  assert.equal(run(["settled"]), "hidden");
  assert.equal(run(["show", "settled", "show", "settled"]), "idle");
});
