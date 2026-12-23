import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { filterLibrary, libraryFilterIds, libraryFilterLabel, libraryFilters, questDetail, questLibrary } from "../../apps/mobile/src/quests/library.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });

test("quest library covers chores, coding and reading and filters by kind", () => {
  for (const kind of ["chore", "coding", "reading"]) assert.ok(filterLibrary(kind).length > 0, kind);
  assert.equal(filterLibrary("all").length, questLibrary.length);
});

test("addQuest appends to the board and a retried key returns the same Rift", async () => {
  const provider = replay("normal");
  const quest = { title: "Wipe the counter", kind: "chore", effort: 1, cadence: "daily", proofKind: "camera" };
  const key = randomUUID();
  const first = await provider.addQuest(quest, key);
  const retry = await provider.addQuest(quest, key);
  assert.deepEqual(retry, first);
  const board = await provider.getQuestBoard();
  assert.equal(board.value.rifts.filter((r) => r.id === first.value.id).length, 1);
  const windowState = await loadScreen("RiftWindow", provider, undefined, { riftId: first.value.id });
  assert.equal(windowState.kind, "ready");
  assert.equal(windowState.data.lines[0], "Wipe the counter");
});

test("adding a quest to an empty board populates Home while keeping tutorial lookups working", async () => {
  const provider = replay("empty");
  assert.deepEqual(await loadScreen("Home", provider), { kind: "empty" });
  assert.equal((await provider.getRift("rift-desk")).ok, true);
  const added = await provider.addQuest(
    { title: "Read one book chapter", kind: "reading", effort: 1, cadence: "daily", proofKind: "recall" },
    randomUUID(),
  );
  assert.equal(added.ok, true);
  const home = await loadScreen("Home", provider);
  assert.equal(home.kind, "ready");
  assert.match(home.data.lines[0], /^Read one book chapter/);
});

test("each filter has a plain label and keeps a non-empty list", () => {
  assert.deepEqual(libraryFilters.map((f) => f.label), ["All", "Chores", "Coding", "Reading"]);
  for (const f of libraryFilters) assert.ok(filterLibrary(f.id).length > 0, f.id);
  assert.deepEqual(libraryFilterIds.map((id) => libraryFilterLabel[id]), ["All", "Chores", "Coding", "Reading"]);
});

test("questDetail reads as one plain line: room, effort, cadence and proof", () => {
  const byId = Object.fromEntries(questLibrary.map((q) => [q.id, q]));
  assert.equal(questDetail(byId["lib-sink"]), "Kitchen · Effort 2 · Daily · Camera proof");
  assert.equal(questDetail(byId["lib-sysdesign"]), "Effort 3 · Weekly · Recall check");
  for (const q of questLibrary) assert.doesNotMatch(questDetail(q), /undefined|_/, q.id);
});

test("QuestLibraryScreen frames the list in SystemPanel with radio choices and one primary action", () => {
  const screen = readFileSync("apps/mobile/src/screens/QuestLibraryScreen.tsx", "utf8");
  assert.match(screen, /<SystemPanel\b[^>]*kicker=\{t\('questLibrary\.kicker'\)\}/);
  assert.match(screen, /<ChoiceGroup label=\{t\('questLibrary\.filter'\)\} options=\{libraryFilterIds\} value=\{kind\}/, "filters are the shared radio group");
  assert.equal((screen.match(/accessibilityRole="radio"/g) ?? []).length, 1, "quests are radio choices; filter radios live in ui/ChoiceGroup.tsx");
  assert.equal((screen.match(/<PrimaryButton\b/g) ?? []).length, 1);
  assert.doesNotMatch(screen, /\(on\)|Selected: /, "selection is state, not label text");
  assert.ok(screen.indexOf("<ActionFooter>") > screen.lastIndexOf("</SystemPanel>"), "the primary sits below the panel in the thumb zone");
});

test("four ChoiceGroup segments form a 2x2 grid; two or three sit on one row", async () => {
  const { segmentBasis } = await import("../../apps/mobile/src/ui/primitives.ts");
  assert.equal(segmentBasis(libraryFilterIds.length), "40%", "Show: All / Chores / Coding / Reading");
  for (const n of [2, 3]) assert.equal(segmentBasis(n), 88);
  const group = readFileSync("apps/mobile/src/ui/ChoiceGroup.tsx", "utf8");
  assert.match(group, /basis=\{segmentBasis\(options\.length\)\}/);
});
