import { test } from "node:test";
import assert from "node:assert/strict";

import { boardRifts, formatRiftLine, maxEffortFor, sampleRifts } from "../../apps/mobile/src/quests/board.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });

test("energy caps effort: low offers small Rifts, steady up to 2, high all", () => {
  assert.deepEqual([maxEffortFor("low"), maxEffortFor("steady"), maxEffortFor("high")], [1, 2, 3]);
  const low = boardRifts(sampleRifts, { cadence: "daily", energy: "low" });
  assert.equal(low.usingSamples, false);
  assert.ok(low.items.length > 0 && low.items.every((r) => r.effort === 1 && r.cadence === "daily"));
  const weekly = boardRifts(sampleRifts, { cadence: "weekly", energy: "high" });
  assert.ok(weekly.items.every((r) => r.cadence === "weekly"));
});

test("an empty board falls back to sample Rifts instead of a blank screen", () => {
  const daily = boardRifts([], { cadence: "daily", energy: "low" });
  assert.equal(daily.usingSamples, true);
  assert.ok(daily.items.length > 0 && daily.items.every((r) => r.sample && r.effort === 1));
  assert.match(formatRiftLine(daily.items[0]), /sample$/);
});

test("RiftWindow opens the filtered top Rift or a sample Rift by riftId while preserving no-ID fallback", async () => {
  const normal = replay("normal");
  const board = await normal.getQuestBoard();
  const weeklyTop = boardRifts(board.value.rifts, { cadence: "weekly", energy: "steady" }).items[0];
  const weeklyState = await loadScreen("RiftWindow", normal, undefined, { riftId: weeklyTop.id });
  assert.equal(weeklyState.kind, "ready");
  assert.equal(weeklyState.data.lines[0], "Clear the floor");

  const sampleTop = boardRifts([], { cadence: "daily", energy: "low" }).items[0];
  const sampleState = await loadScreen("RiftWindow", replay("empty"), undefined, { riftId: sampleTop.id });
  assert.equal(sampleState.kind, "ready");
  assert.equal(sampleState.data.lines[0], sampleTop.title);

  assert.equal((await loadScreen("RiftWindow", normal)).data.lines[0], "Clear the desk");
  assert.deepEqual(await loadScreen("RiftWindow", replay("empty")), { kind: "empty" });
});
