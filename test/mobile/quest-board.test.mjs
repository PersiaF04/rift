import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { questBoard, sampleRifts } from "../../apps/mobile/src/quests/board.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });
const rift = (id, effort, cadence) => ({ id, title: id, effort, cadence, xpPreview: 40, proofKind: "housemate", sample: false });
const ids = (board) => board.rifts.map((r) => r.id);

test("energy caps effort and keeps the server's order", () => {
  const rifts = [rift("big", 3, "daily"), rift("small", 1, "daily"), rift("mid", 2, "daily")];
  assert.deepEqual(ids(questBoard(rifts, "daily", "low")), ["small"]);
  assert.deepEqual(ids(questBoard(rifts, "daily", "medium")), ["small", "mid"]);
  assert.deepEqual(ids(questBoard(rifts, "daily", "high")), ["big", "small", "mid"]);
  assert.equal(questBoard(rifts, "daily", "high").note, undefined);
});

test("daily and weekly boards are separate; a Rift without a cadence is daily", () => {
  const rifts = [rift("week", 1, "weekly"), rift("plain", 1, undefined)];
  assert.deepEqual(ids(questBoard(rifts, "daily", "low")), ["plain"]);
  assert.deepEqual(ids(questBoard(rifts, "weekly", "low")), ["week"]);
});

test("every empty board shows labelled samples that fit, and says why", () => {
  for (const cadence of ["daily", "weekly"]) for (const energy of ["low", "medium", "high"]) {
    const board = questBoard([], cadence, energy);
    assert.ok(board.rifts.length > 0 && board.rifts.every((r) => r.sample && r.cadence === cadence), `${cadence} ${energy}`);
    assert.ok(energy !== "low" || board.rifts.every((r) => r.effort === 1));
    assert.match(board.note, /^Sample Rifts\. Clear one/);
  }
  assert.match(questBoard([rift("big", 3, "daily")], "daily", "low").note, /^Sample Rifts\. Nothing on your board fits/);
});

test("the Rift window opens the Rift it was given; samples open on an empty board and offline", async () => {
  const open = (scenario, id) => loadScreen("RiftWindow", replay(scenario), undefined, { riftId: id });
  const floor = await open("normal", "rift-floor");
  assert.deepEqual([floor.data.lines[0], floor.data.surface], ["Clear the floor", "floor"]);
  assert.deepEqual(await open("normal", "gone"), { kind: "error", retryable: false });
  for (const scenario of ["empty", "offline"]) for (const s of sampleRifts) assert.equal((await open(scenario, s.id)).data.lines[0], s.title);
});

test("HomeScreen makes every quest row tappable, uses clean XP readouts, and links to core destinations", () => {
  const home = readFileSync("apps/mobile/src/screens/HomeScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.match(en, /'home\.kicker':\s*'QUEST BOARD'/);
  assert.match(home, /onPress=\{\(\) => openRift\(r\.id\)\}/);
  assert.match(home, /t\('board\.xp'/);
  for (const dest of ["'Status'", "'Household'", "'Ledger'", "'Settings'"]) {
    assert.ok(home.includes(dest), `HomeScreen missing quick link to ${dest}`);
  }
});

test("HomeScreen board filters use the shared ChoiceGroup radio picker, not a hand-rolled copy", () => {
  const home = readFileSync("apps/mobile/src/screens/HomeScreen.tsx", "utf8");
  assert.equal(home.match(/<ChoiceGroup\b/g)?.length, 2, "cadence and energy pickers");
  assert.match(home, /<ChoiceGroup label=\{t\('board\.cadence'\)\} options=\{cadences\} value=\{cadence\}[^>]*onChange=\{setCadence\}/);
  assert.match(home, /<ChoiceGroup label=\{t\('board\.energy'\)\} options=\{energies\} value=\{energy\}[^>]*onChange=\{setEnergy\}/);
  assert.doesNotMatch(home, /accessibilityRole="radio/, "radio semantics live in ui/ChoiceGroup.tsx only");
  assert.doesNotMatch(home, /function Choice\b/);
});
