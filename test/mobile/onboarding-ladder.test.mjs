import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { RANK_THRESHOLDS } from "@rift/rules";
import { rungs } from "../../apps/mobile/src/onboarding/ladder.ts";

test("the ladder is drawn S at the top down to E, one step per rank", () => {
  assert.deepEqual(rungs("E").map((r) => r.rank), ["S", "A", "B", "C", "D", "E"]);
  assert.deepEqual(rungs("E").map((r) => r.climb), [5, 4, 3, 2, 1, 0]);
});

test("exactly one rung is lit: the current rank", () => {
  for (const rank of Object.keys(RANK_THRESHOLDS)) {
    assert.deepEqual(rungs(rank).filter((r) => r.current).map((r) => r.rank), [rank]);
  }
});

test("XP floors come from the shared rules package, not a copy", () => {
  for (const r of rungs("C")) assert.equal(r.xp, RANK_THRESHOLDS[r.rank]);
});

test("step 2 of onboarding shows the ladder with a new player's rank E lit", () => {
  assert.match(readFileSync("apps/mobile/src/screens/WelcomeScreen.tsx", "utf8"), /<RankLadder current="E" progress=/);
});

test("rungs light from E up to S and all are lit by the end of the entrance", () => {
  const up = rungs("E").reverse().map((r) => r.lights);
  for (const [i, [from, to]] of up.entries()) {
    assert.ok(from < to && from >= 0 && to <= 1);
    if (i) assert.ok(from > up[i - 1][0]);
  }
  assert.equal(up.at(-1)[1], 1);
});
