import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { afterChallenge, challengeView, duelLine, eligibleOpponents, rankEntries } from "../../apps/mobile/src/social/social.ts";

const replay = (scenario = "normal") => createReplayProvider({ scenario, sleep: async () => {} });
const makeKey = () => createKeyFactory(() => "11111111-1111-4111-8111-111111111111")();

test("rankEntries sorts by weekly XP descending with alphabetical tie-break", () => {
  const ranked = rankEntries([
    { playerId: "2", name: "Sam", weeklyXp: 100 },
    { playerId: "1", name: "Ali", weeklyXp: 100 },
    { playerId: "3", name: "Jo", weeklyXp: 180 },
  ]);
  assert.deepEqual(ranked.map((r) => `${r.rank}:${r.name}:${r.weeklyXp}`), ["1:Jo:180", "2:Ali:100", "3:Sam:100"]);
});

test("duelLine reflects the server-decided status, never recomputing winners client-side", () => {
  const base = { id: "d1", opponentId: "m-sam", opponentName: "Sam", myXp: 50, opponentXp: 200, endsAt: "2026-12-14T00:00:00Z" };
  assert.match(duelLine({ ...base, status: "pending" }), /^Pending duel with Sam · ends 2026-12-14$/);
  assert.match(duelLine({ ...base, status: "active" }), /^Active duel with Sam: 50 vs 200 XP · ends 2026-12-14$/);
  assert.match(duelLine({ ...base, status: "won" }), /^Won vs Sam \(50–200 XP\)$/);
  assert.match(duelLine({ ...base, status: "lost" }), /^Lost vs Sam \(50–200 XP\)$/);
  assert.match(duelLine({ ...base, status: "tied" }), /^Tied vs Sam \(50–200 XP\)$/);
});

test("eligibleOpponents skips muted friends and anyone with an open duel", () => {
  const friends = [
    { id: "m-sam", handle: "@sam", name: "Sam", privacy: "full", weeklyXp: 160 },
    { id: "m-ali", handle: "@ali", name: "Ali", privacy: "summary", weeklyXp: 140 },
    { id: "m-jo", handle: "@jo", name: "Jo", privacy: "summary", weeklyXp: 90, muted: true },
  ];
  const duels = [{ id: "d1", opponentId: "m-ali", opponentName: "Ali", myXp: 0, opponentXp: 0, endsAt: "2026-12-14T00:00:00Z", status: "active" }];
  assert.deepEqual(eligibleOpponents(friends, duels).map((f) => f.id), ["m-sam"]);
});

test("challengeView covers idle, sending, sent and offline/error retries", () => {
  assert.match(challengeView({ kind: "idle" }, "Sam").note, /server decides the result/);
  assert.equal(challengeView({ kind: "sending", opponentName: "Sam" }).busy, true);
  const sent = afterChallenge({ ok: true, value: { id: "d2", opponentId: "m-sam", opponentName: "Sam", myXp: 0, opponentXp: 0, endsAt: "2026-12-14T00:00:00Z", status: "pending" } });
  assert.match(challengeView(sent).note, /Challenge sent to Sam/);
  assert.match(challengeView(afterChallenge({ ok: false, error: { kind: "offline" } })).note, /offline/);
  assert.match(challengeView(afterChallenge({ ok: false, error: { kind: "unavailable" } })).note, /Nothing was lost/);
});

test("ReplayProvider getSocial and challengeDuel honour empty, offline, not_found and idempotency", async () => {
  const empty = await replay("empty").getSocial();
  assert.equal(empty.ok && empty.value.friends.length, 0);
  assert.equal((await replay("offline").getSocial()).ok, false);

  const p = replay("normal");
  assert.deepEqual(await p.challengeDuel("missing", makeKey()), { ok: false, error: { kind: "not_found" } });
  const key = makeKey();
  const first = await p.challengeDuel("m-sam", key);
  const second = await p.challengeDuel("m-sam", key);
  assert.equal(first.ok && second.ok, true);
  assert.equal(first.value.id, second.value.id);
  const allDuels = (await p.getSocial()).value.duels;
  assert.equal(allDuels.filter((d) => d.opponentId === "m-sam").length, 1);
  assert.equal(new Set(allDuels.map((d) => d.id)).size, allDuels.length);
});
