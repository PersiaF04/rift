import { test } from "node:test";
import assert from "node:assert/strict";

import { boardRifts, formatRiftLine, maxEffortFor, sampleRifts } from "../../apps/mobile/src/quests/board.ts";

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
