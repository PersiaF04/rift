import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { filterLibrary, questLibrary } from "../../apps/mobile/src/quests/library.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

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
});
