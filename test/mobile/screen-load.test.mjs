import { test } from "node:test";
import assert from "node:assert/strict";

import { loadScreen, previewState, toState } from "../../apps/mobile/src/screens/load.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { routes } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });

test("the quest board shows the recorded Rifts as sample previews", async () => {
  const state = await loadScreen("Home", replay("normal"));
  assert.equal(state.kind, "ready");
  assert.match(state.data.lines[0], /^Clear the desk, about 40 XP, sample$/);
});

test("an empty board and a missing top Rift are designed empty states", async () => {
  assert.deepEqual(await loadScreen("Home", replay("empty")), { kind: "empty" });
  assert.deepEqual(await loadScreen("RiftWindow", replay("empty")), { kind: "empty" });
});

test("offline and outage replays reach the offline and error states on every loading screen", async () => {
  for (const name of ["Home", "RiftWindow", "Result", "Status"]) {
    assert.deepEqual(await loadScreen(name, replay("offline")), { kind: "offline" }, name);
    assert.deepEqual(await loadScreen(name, replay("error")), { kind: "error", retryable: true }, name);
  }
});

test("only transient errors offer a retry", () => {
  assert.equal(toState({ ok: false, error: { kind: "rate_limited", retryAfterSeconds: 5 } }).retryable, true);
  assert.equal(toState({ ok: false, error: { kind: "not_found" } }).retryable, false);
});

test("status spells out rank, XP and every stat", async () => {
  const { data } = await loadScreen("Status", replay("normal"));
  assert.deepEqual(data.lines.slice(0, 2), ["Rank E", "120 XP, 380 to the next rank"]);
  assert.equal(data.lines.length, 7);
});

test("screens without a loader are ready, and any designed state can be previewed", async () => {
  for (const r of routes) assert.notEqual((await loadScreen(r.name, replay("normal"), createReplayLens())).kind, "loading", r.id);
  for (const kind of ["empty", "loading", "error", "offline"]) assert.equal(previewState(kind).kind, kind);
  assert.equal(previewState(undefined), undefined);
  assert.equal(previewState("ready"), undefined);
  assert.equal(previewState("constructor"), undefined);
});

test("the Lens shows the scene, what was hidden and the AR or flat view; a failed scan is the error state", async () => {
  const lens = (o) => loadScreen("Lens", replay("normal"), createReplayLens(o));
  assert.deepEqual((await lens()).data.lines, ["A desk is in view", "Hidden on this phone: face", "Lens view"]);
  assert.deepEqual(await lens({ detect: async () => ({ regions: [] }) }), { kind: "empty" });
  assert.deepEqual(await lens({ detect: async () => { throw new Error("model"); } }), { kind: "error", retryable: true });
});
