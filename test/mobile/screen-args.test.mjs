import { test } from "node:test";
import assert from "node:assert/strict";

import { LOAD_KEYS, loadKeyValues, screenArgs } from "../../apps/mobile/src/screens/screenArgs.ts";

test("screenArgs reads (params), (preview) and (preview, riftId or params) the way screens call useScreen", () => {
  assert.deepEqual(screenArgs(), { params: undefined, preview: undefined });
  assert.deepEqual(screenArgs({ riftId: "r1", state: "empty" }), { params: { riftId: "r1", state: "empty" }, preview: "empty" });
  assert.deepEqual(screenArgs("offline"), { params: { state: "offline" }, preview: "offline" });
  assert.deepEqual(screenArgs("error", "r2"), { params: { riftId: "r2", state: "error" }, preview: "error" });
  assert.deepEqual(screenArgs("ready", { proofId: "p1", state: "loading" }), { params: { proofId: "p1", state: "ready" }, preview: "ready" });
  assert.deepEqual(screenArgs(undefined, { ledgerId: "l1" }), { params: { ledgerId: "l1" }, preview: undefined });
  assert.deepEqual(screenArgs(undefined, "r3"), { params: { riftId: "r3" }, preview: undefined });
});

test("loadKeyValues lists one value per LOAD_KEYS entry, so useCallback deps keep a fixed length", () => {
  assert.equal(loadKeyValues(undefined).length, LOAD_KEYS.length);
  const values = loadKeyValues({ riftId: "r1", day: 3, page: 2, state: "empty" });
  assert.deepEqual(values, LOAD_KEYS.map((k) => ({ riftId: "r1", day: 3 })[k]));
  assert.ok(!LOAD_KEYS.includes("state") && !LOAD_KEYS.includes("page"), "preview and paging don't reload through params");
});
