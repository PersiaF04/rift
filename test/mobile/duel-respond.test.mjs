import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { t } from "../../apps/mobile/src/i18n/index.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { afterMove, challengeAfterMove, duelMoves, moveNote, withDuel } from "../../apps/mobile/src/social/duel-respond.ts";

const duel = (status, duelId = "d1") => ({ duelId, opponentId: "m-ali", opponentName: "Ali", status, myXp: 120, opponentXp: 140, endsAt: "2026-12-07T00:00:00Z" });

test("a row offers forfeit while active, cancel on a challenge I sent, and nothing it can't prove", () => {
  assert.deepEqual(duelMoves(duel("active"), false), ["forfeit"]);
  assert.deepEqual(duelMoves(duel("active"), true), ["forfeit"]);
  assert.deepEqual(duelMoves(duel("pending"), true), ["cancel"]);
  // The board doesn't say who sent a pending duel, so a stranger's pending row offers no guess.
  assert.deepEqual(duelMoves(duel("pending"), false), []);
  for (const ended of ["won", "lost", "draw"]) assert.deepEqual(duelMoves(duel(ended), true), []);
  for (const a of ["accept", "decline", "cancel", "forfeit"]) assert.notEqual(t(`friends.duel.${a}`), `friends.duel.${a}`);
});

test("the board follows the receipt: ended challenges leave, a forfeit is a loss, accept starts it", () => {
  const board = [duel("pending"), duel("active", "d2")];
  for (const status of ["declined", "cancelled", "expired"]) assert.deepEqual(afterMove(board, { duelId: "d1", status }).map((d) => d.duelId), ["d2"]);
  assert.equal(afterMove(board, { duelId: "d2", status: "forfeited" })[1].status, "lost");
  assert.equal(afterMove(board, { duelId: "d1", status: "active" })[0].status, "active");
  assert.deepEqual(afterMove(board, { duelId: "d1", status: "settled" }), board);
  assert.deepEqual(afterMove(board, { duelId: "other", status: "cancelled" }), board);
});

test("every move result says what happened; a refusal didn't change the duel, a lost response is unconfirmed", () => {
  assert.equal(moveNote({ ok: true, value: { duelId: "d1", status: "cancelled" } }, "cancel", "Ali"), "Challenge cancelled. (Ali)");
  // A lost response may follow a commit, so neither says the duel didn't change.
  for (const kind of ["offline", "unavailable"]) {
    const note = moveNote({ ok: false, error: { kind } }, "forfeit", "Ali");
    assert.match(note, /isn't confirmed.*won't apply twice/);
    assert.doesNotMatch(note, /didn't change/);
  }
  assert.match(moveNote({ ok: false, error: { kind: "invalid", message: "x", code: "not_active" } }, "forfeit", "Ali"), /already changed/);
  assert.match(moveNote({ ok: false, error: { kind: "not_found" } }, "cancel", "Ali"), /already changed/);
  assert.match(moveNote({ ok: false, error: { kind: "rate_limited", retryAfterSeconds: 5 } }, "cancel", "Ali"), /didn't change\. Try again/);
});

test("on replay, a challenge I send offers cancel, and the receipt clears it from the board", async () => {
  const p = createReplayProvider({ scenario: "normal", sleep: async () => {} });
  const sent = await p.challengeDuel("m-sam", randomUUID());
  assert.deepEqual(duelMoves(sent.value, true), ["cancel"]);
  const r = await p.respondDuel(sent.value.duelId, "cancel", randomUUID());
  const board = afterMove((await p.getSocial()).value.duels.concat(sent.value), r.value);
  assert.equal(board.some((d) => d.duelId === sent.value.duelId), false);
  const active = board.find((d) => d.status === "active");
  const forfeit = await p.respondDuel(active.duelId, duelMoves(active, false)[0], randomUUID());
  assert.equal(afterMove(board, forfeit.value).find((d) => d.duelId === active.duelId).status, "lost");
});

test("a challenge receipt and a move land on the board in either order without undoing each other", () => {
  const board = [duel("active", "d-ali")], sam = { ...duel("pending", "d-sam"), opponentId: "m-sam", opponentName: "Sam" };
  const forfeit = { duelId: "d-ali", status: "forfeited" };
  const moveFirst = withDuel(afterMove(board, forfeit), sam), challengeFirst = afterMove(withDuel(board, sam), forfeit);
  assert.deepEqual(moveFirst, challengeFirst);
  assert.deepEqual(moveFirst.map((d) => [d.duelId, d.status]), [["d-ali", "lost"], ["d-sam", "pending"]]);
  // A repeated challenge receipt replaces its row rather than adding a second one.
  assert.equal(withDuel(moveFirst, sam).length, 2);
});

test("a move clears only its own duel's challenge line; a failed challenge's retry survives a move on another duel", () => {
  const sent = { kind: "sent", duel: duel("pending", "d-sam") };
  assert.deepEqual(challengeAfterMove(sent, "d-sam"), { kind: "idle" });
  assert.equal(challengeAfterMove(sent, "d-ali"), sent);
  const failed = { kind: "failed", opponentId: "m-sam", opponentName: "Sam", error: { kind: "offline" } };
  assert.equal(challengeAfterMove(failed, "d-ali"), failed);
});

test("on replay, a committed move whose response was lost answers its retry with the same key and receipt", async () => {
  const p = createReplayProvider({ scenario: "normal", sleep: async () => {} });
  const key = randomUUID(), committed = await p.respondDuel("duel-ali", "forfeit", key); // the response that never arrived
  assert.equal(committed.ok, true);
  assert.deepEqual(await p.respondDuel("duel-ali", "forfeit", key), committed);
  assert.equal((await p.respondDuel("duel-ali", "forfeit", randomUUID())).ok, false); // a new key would be refused, not reapplied
});
