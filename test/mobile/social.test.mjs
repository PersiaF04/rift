import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { copyFor } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";
import { afterChallenge, boardLines, challengeable, challengeView, duelLine } from "../../apps/mobile/src/social/social.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });
test("S20 ranks household and friends boards by XP with weekly reset and no global board", () => {
  const entries = [{ id: "2", name: "Persia", rank: "E", xp: 120, me: true }, { id: "1", name: "Sam", rank: "D", xp: 180 }];
  assert.deepEqual(boardLines(entries, "friends", "2026-12-07T00:00:00Z"),
    ["Friends weekly board", "1. Sam, Rank D, 180 XP", "2. Persia (you), Rank E, 120 XP", "Weekly reset: 2026-12-07"]);
  assert.equal(boardLines(entries, "household", "2026-12-07T00:00:00Z")[0], "Household weekly board");
});
test("duels read plainly and exclude friends with an open duel from new challenges", () => {
  const friends = [{ id: "m-sam", handle: "@sam", name: "Sam", rank: "D", weeklyXp: 180 }, { id: "m-ali", handle: "@ali", name: "Ali", rank: "E", weeklyXp: 140 }];
  const active = { duelId: "d1", opponentId: "m-ali", opponentName: "Ali", status: "active", myXp: 120, opponentXp: 140, endsAt: "2026-12-07T00:00:00Z" };
  assert.deepEqual(challengeable(friends, [active]).map((f) => f.id), ["m-sam"]);
  assert.match(duelLine(active), /server decides 2026-12-07/);
  assert.match(duelLine({ ...active, status: "pending" }), /pending acceptance/);
  assert.match(duelLine({ ...active, status: "won" }), /won \(120 vs 140 XP\)/);
});
test("challenge flow covers picking, sending, receipt, and offline or transient retry", () => {
  assert.equal(challengeView({ kind: "picking", selectedId: "m-sam" }).action, "Send duel challenge");
  assert.equal(challengeView({ kind: "sending", opponentName: "Sam" }).busy, true);
  assert.equal(challengeView(afterChallenge({ ok: true, value: { duelId: "d2", opponentId: "m-sam", opponentName: "Sam", status: "pending", myXp: 0, opponentXp: 0, endsAt: "2026-12-07T00:00:00Z" } }, "m-sam", "Sam")).title, "Challenge sent to Sam");
  assert.match(challengeView(afterChallenge({ ok: false, error: { kind: "offline" } }, "m-sam", "Sam")).note, /offline/);
  assert.equal(challengeView(afterChallenge({ ok: false, error: { kind: "unavailable" } }, "m-sam", "Sam")).action, "Try again");
});
test("S20 loads board and duels, reaches invite empty/offline/error states, and challenges idempotently", async () => {
  assert.equal(copyFor("Friends").empty.title, "Invite friends");
  assert.equal((await loadScreen("Friends", replay("normal"))).kind, "ready");
  assert.deepEqual(await loadScreen("Friends", replay("empty")), { kind: "empty" });
  const houseOnly = { ...replay("normal"), getSocial: async () => ({ ok: true, value: { ...(await replay("normal").getSocial()).value, friends: [], friendsBoard: [], duels: [] } }) };
  assert.equal((await loadScreen("Friends", houseOnly)).data.lines[0], "Household weekly board");
  assert.deepEqual(await loadScreen("Friends", replay("offline")), { kind: "offline" });
  assert.deepEqual(await loadScreen("Friends", replay("error")), { kind: "error", retryable: true });
  const p = replay("normal"), key = randomUUID(), first = await p.challengeDuel("m-sam", key);
  assert.deepEqual(await p.challengeDuel("m-sam", key), first);
  assert.equal((await p.challengeDuel("m-sam", randomUUID())).value.duelId, first.value.duelId);
  assert.deepEqual(await p.challengeDuel("unknown", randomUUID()), { ok: false, error: { kind: "not_found" } });
});
