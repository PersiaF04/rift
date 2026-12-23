import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { filterLibrary, questLibrary } from "../../apps/mobile/src/quests/library.ts";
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
