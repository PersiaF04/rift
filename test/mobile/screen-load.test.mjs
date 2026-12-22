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
  assert.equal(state.data.home[0].isTop, true);
  assert.equal(state.data.home[0].title, "Clear the desk");
  assert.equal(state.data.home[0].xpLabel, "About 40 XP");
  assert.equal(state.data.home[1].isTop, false);
});

test("an empty board and a missing top Rift are designed empty states", async () => {
  assert.deepEqual(await loadScreen("Home", replay("empty")), { kind: "empty" });
  assert.deepEqual(await loadScreen("RiftWindow", replay("empty")), { kind: "empty" });
});

test("offline and outage replays reach the offline and error states on every loading screen", async () => {
  for (const name of ["Home", "RiftWindow", "Judging", "Result", "Status"]) {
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

test("the Lens shows the scene, confidence, what was hidden and the AR or flat view; a failed scan is the error state", async () => {
  const lens = (o) => loadScreen("Lens", replay("normal"), createReplayLens(o));
  assert.deepEqual((await lens()).data.lines, ["A desk is in view (92% confidence)", "Hidden on this phone: face", "Lens view"]);
  assert.equal((await lens({ detect: async () => ({ surface: "sink", regions: [] }) })).data.lines[0], "A sink is in view");
  assert.deepEqual(await lens({ detect: async () => ({ regions: [] }) }), { kind: "empty" });
  assert.deepEqual(await lens({ detect: async () => { throw new Error("model"); } }), { kind: "error", retryable: true });
});

test("the house screens read the household, and no house yet is a designed empty state", async () => {
  const lines = async (name) => (await loadScreen(name, replay("normal"))).data.lines;
  const household = (await loadScreen("Household", replay("normal"))).data;
  assert.deepEqual(household.lines.slice(0, 2), ["Flat 3", "Persia (you), Sam, Ali, Jo"]);
  assert.equal(household.household.name, "Flat 3");
  assert.equal(household.household.memberCount, 4);
  assert.equal(household.household.roster, "Persia (you), Sam, Ali, Jo");
  assert.match(household.household.conflict, /^Sam claimed it first:/);
  assert.equal((await lines("RotaWeek"))[0], "Mon: Bins, Persia");
  assert.match((await lines("RotaWeek")).at(-1), /^Sam claimed it first: Wed, Floors\. Pick another day\.$/);
  assert.match((await lines("Invite"))[1], /QR code: placeholder/);
  assert.match((await lines("SpotCheck"))[1], /already confirmed by Jo/);
  for (const name of ["Household", "RotaWeek", "Invite", "SpotCheck"]) {
    assert.deepEqual(await loadScreen(name, replay("empty")), { kind: "empty" }, name);
    assert.deepEqual(await loadScreen(name, replay("offline")), { kind: "offline" }, name);
  }
});

test("the result reads the verdict; a rejection is ready content, never an error", async () => {
  assert.deepEqual((await loadScreen("Result", replay("normal"))).data.lines, ["Approved, 40 XP"]);
  const rejected = await loadScreen("Result", replay("rejected"));
  assert.equal(rejected.kind, "ready");
  assert.match(rejected.data.lines[0], /^Rejected: /);
  assert.notEqual((await loadScreen("Result", replay("empty"))).kind, "empty");
});
test("the S21 inbox lists appeal outcomes and reaches empty and offline states", async () => {
  const ready = await loadScreen("Inbox", replay("normal"));
  assert.equal(ready.kind, "ready");
  assert.ok(ready.data.lines.some((line) => /Appeal overturned, \+60 XP/.test(line)));
  assert.ok(ready.data.lines.some((line) => /Appeal upheld/.test(line)));
  assert.deepEqual(await loadScreen("Inbox", replay("empty")), { kind: "empty" });
  assert.deepEqual(await loadScreen("Inbox", replay("offline")), { kind: "offline" });
});
test("linked services loads the status list and reaches empty, offline and error states", async () => {
  assert.deepEqual((await loadScreen("LinkedServices", replay("normal"))).data.lines, ["GitHub: Connected"]);
  assert.deepEqual(await loadScreen("LinkedServices", replay("empty")), { kind: "empty" });
  assert.deepEqual(await loadScreen("LinkedServices", replay("offline")), { kind: "offline" });
  assert.deepEqual(await loadScreen("LinkedServices", replay("error")), { kind: "error", retryable: true });
});
test("judging shows a server-supplied ETA when pending and never invents a fixed one", async () => {
  assert.deepEqual((await loadScreen("Judging", replay("normal"))).data.lines, ["The Keeper is checking"]);
  const pending = { getVerdict: async (proofId) => ({ ok: true, value: { proofId, status: "pending_verification", estimateSeconds: 35 } }) };
  assert.deepEqual((await loadScreen("Judging", pending)).data.lines, ["The Keeper is checking, about 35 seconds"]);
});

test("inbox, notification settings and deep-linked Rift/proof/Ledger screens load their exact targets", async () => {
  const lens = createReplayLens();
  assert.match((await loadScreen("Inbox", replay("normal"), lens)).data.lines[0], /^A Rift is waiting:/);
  assert.deepEqual(await loadScreen("Inbox", replay("empty"), lens), { kind: "empty" });
  assert.deepEqual(await loadScreen("Inbox", replay("offline"), lens), { kind: "offline" });
  assert.deepEqual((await loadScreen("NotificationSettings", replay("normal"), lens)).data.lines, ["Quiet hours 22:00–8:00", "Weekly cap 14"]);
  assert.equal((await loadScreen("RiftWindow", replay("normal"), lens, { riftId: "rift-sink" })).data.lines[0], "Empty the sink");
  assert.deepEqual(await loadScreen("RiftWindow", replay("normal"), lens, { riftId: "missing" }), { kind: "error", retryable: false });
  assert.equal((await loadScreen("Ledger", replay("normal"), lens, { ledgerId: "2026-W49" })).data.lines[0], "Ledger 2026-W49");
  assert.deepEqual(await loadScreen("Ledger", replay("normal"), lens), { kind: "empty" });
});
