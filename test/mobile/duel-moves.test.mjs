import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createHttpProvider, createMemoryTokenStore } from "../../apps/mobile/src/providers/http/HttpProvider.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { moveDuel } from "../../apps/mobile/src/social/duel-moves.ts";

const duel = (status, id = "d1") => ({ duelId: id, opponentId: "m-sam", opponentName: "Sam", status, myXp: 30, opponentXp: 40, endsAt: "2026-12-07T00:00:00Z" });
const replay = (scenario = "normal") => createReplayProvider({ scenario, sleep: async () => {} });

test("moveDuel follows §5: the opponent accepts or declines, the challenger cancels, either side forfeits an active duel", () => {
  const other = duel("active", "d2"), pending = duel("pending"), board = [pending, other];
  assert.deepEqual(moveDuel(board, pending, "accept", false), { ok: true, receipt: { duelId: "d1", status: "active" }, duels: [{ ...pending, status: "active" }, other] });
  assert.deepEqual(moveDuel(board, pending, "decline", false), { ok: true, receipt: { duelId: "d1", status: "declined" }, duels: [other] });
  assert.deepEqual(moveDuel(board, pending, "cancel", true), { ok: true, receipt: { duelId: "d1", status: "cancelled" }, duels: [other] });
  assert.deepEqual(moveDuel(board, other, "forfeit", false), { ok: true, receipt: { duelId: "d2", status: "forfeited" }, duels: [pending, { ...other, status: "lost" }] });
});

test("moveDuel refuses a move by the wrong side, on the wrong state, or on an ended duel, with the server's reasons", () => {
  const pending = duel("pending");
  assert.deepEqual(moveDuel([pending], pending, "accept", true), { ok: false, reason: "wrong_party" });
  assert.deepEqual(moveDuel([pending], pending, "decline", true), { ok: false, reason: "wrong_party" });
  assert.deepEqual(moveDuel([pending], pending, "cancel", false), { ok: false, reason: "wrong_party" });
  assert.deepEqual(moveDuel([pending], pending, "forfeit", true), { ok: false, reason: "not_active" });
  assert.deepEqual(moveDuel([duel("active")], duel("active"), "accept", false), { ok: false, reason: "not_pending" });
  for (const status of ["won", "lost", "draw"]) {
    assert.deepEqual(moveDuel([duel(status)], duel(status), "forfeit", false), { ok: false, reason: "not_active" });
    assert.deepEqual(moveDuel([duel(status)], duel(status), "cancel", true), { ok: false, reason: "not_pending" });
  }
});

test("replay respondDuel moves the board's duel once per key and refuses an unknown duel or a wrong move", async () => {
  const p = replay(), sent = (await p.challengeDuel("m-sam", randomUUID())).value, key = randomUUID();
  assert.deepEqual((await p.respondDuel(sent.duelId, "accept", randomUUID())).error, { kind: "invalid", message: "This duel can't accept now.", code: "wrong_party" });
  const first = await p.respondDuel(sent.duelId, "cancel", key);
  assert.deepEqual(first, { ok: true, value: { duelId: sent.duelId, status: "cancelled" } });
  assert.deepEqual(await p.respondDuel(sent.duelId, "cancel", key), first, "a retried tap replays the first answer");
  assert.equal((await p.getSocial()).value.duels.some((d) => d.duelId === sent.duelId), false);
  assert.deepEqual((await p.respondDuel("duel-ali", "forfeit", randomUUID())).value, { duelId: "duel-ali", status: "forfeited" });
  assert.equal((await p.getSocial()).value.duels.find((d) => d.duelId === "duel-ali").status, "lost");
  assert.deepEqual(await p.respondDuel("nope", "accept", randomUUID()), { ok: false, error: { kind: "not_found" } });
  assert.deepEqual(await replay("offline").respondDuel("duel-ali", "forfeit", randomUUID()), { ok: false, error: { kind: "offline" } });
});

test("replay decides concurrent moves on the current board, so neither undoes the other", async () => {
  const p = replay(), a = (await p.challengeDuel("m-sam", randomUUID())).value;
  const [cancel, forfeit] = await Promise.all([p.respondDuel(a.duelId, "cancel", randomUUID()), p.respondDuel("duel-ali", "forfeit", randomUUID())]);
  assert.deepEqual([cancel.value.status, forfeit.value.status], ["cancelled", "forfeited"]);
  assert.deepEqual((await p.getSocial()).value.duels.map((d) => [d.duelId, d.status]), [["duel-ali", "lost"]]);
  const b = (await p.challengeDuel("m-sam", randomUUID())).value;
  const twice = await Promise.all([p.respondDuel(b.duelId, "cancel", randomUUID()), p.respondDuel(b.duelId, "cancel", randomUUID())]);
  assert.deepEqual(twice.map((r) => r.ok), [true, false], "the second cancel finds the duel gone");
  const c = (await p.challengeDuel("m-sam", randomUUID())).value, key = randomUUID();
  const retried = await Promise.all([p.respondDuel(c.duelId, "cancel", key), p.respondDuel(c.duelId, "cancel", key)]);
  assert.deepEqual(retried, [{ ok: true, value: { duelId: c.duelId, status: "cancelled" } }, { ok: true, value: { duelId: c.duelId, status: "cancelled" } }],
    "two concurrent retries of one tap both get the first answer");
  assert.equal((await p.getSocial()).value.duels.some((d) => d.duelId === c.duelId), false);
});

test("http respondDuel posts the action to /v1/duels/:id/:action with the tap's key and keeps a 409's reason", async () => {
  const calls = [], tokens = createMemoryTokenStore();
  await tokens.set("tok-1");
  const answers = [new Response(JSON.stringify({ duelId: "d 1", status: "active" }), { status: 200 }),
    new Response(JSON.stringify({ error: { code: "expired", message: "this duel can't accept now" } }), { status: 409 })];
  const http = createHttpProvider({ baseUrl: "https://api.staging.rift.example", tokens, fetch: async (url, init) => (calls.push({ url, init }), answers.shift()) });
  assert.deepEqual(await http.respondDuel("d 1", "accept", "duel-key-1"), { ok: true, value: { duelId: "d 1", status: "active" } });
  assert.deepEqual([calls[0].url, calls[0].init.method, calls[0].init.body], ["https://api.staging.rift.example/v1/duels/d%201/accept", "POST", undefined]);
  assert.equal(calls[0].init.headers["idempotency-key"], "duel-key-1");
  assert.deepEqual(await http.respondDuel("d 1", "accept", "duel-key-2"), { ok: false, error: { kind: "invalid", message: "this duel can't accept now", code: "expired" } });
});
