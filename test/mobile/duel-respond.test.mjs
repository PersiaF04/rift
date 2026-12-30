import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { t } from "../../apps/mobile/src/i18n/index.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { afterMove, duelMoves, moveNote } from "../../apps/mobile/src/social/duel-respond.ts";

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

test("every move result says what happened, and a failure says the duel didn't change", () => {
  assert.equal(moveNote({ ok: true, value: { duelId: "d1", status: "cancelled" } }, "cancel", "Ali"), "Challenge cancelled. (Ali)");
  assert.match(moveNote({ ok: false, error: { kind: "offline" } }, "forfeit", "Ali"), /offline.*didn't change/);
  assert.match(moveNote({ ok: false, error: { kind: "invalid", message: "x", code: "not_active" } }, "forfeit", "Ali"), /already changed/);
  assert.match(moveNote({ ok: false, error: { kind: "not_found" } }, "cancel", "Ali"), /already changed/);
  assert.match(moveNote({ ok: false, error: { kind: "unavailable" } }, "cancel", "Ali"), /didn't change\. Try again/);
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
