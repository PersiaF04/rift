import { test } from "node:test";
import assert from "node:assert/strict";

import {
  KIND_LABEL,
  NOTIFICATION_KINDS,
  deepLinkFor,
  parseDeepLink,
  routeForTarget,
} from "../../apps/mobile/src/notifications/deepLinks.ts";

const samples = [
  { target: { kind: "rota_turn", turnId: "turn-42" }, url: "rift://rota/turn-42", screen: "RotaWeek", params: { turnId: "turn-42" } },
  { target: { kind: "rift_waiting", riftId: "rift-9" }, url: "rift://rift/rift-9", screen: "ActiveRift", params: { riftId: "rift-9" } },
  { target: { kind: "proof_judged", proofId: "proof-77" }, url: "rift://proof/proof-77", screen: "Result", params: { proofId: "proof-77" } },
  { target: { kind: "appeal_outcome", appealId: "app-3" }, url: "rift://appeal/app-3", screen: "Appeal", params: { appealId: "app-3" } },
  { target: { kind: "rank_up", rank: "C" }, url: "rift://rank-up/C", screen: "RankUp", params: { rank: "C" } },
  { target: { kind: "ledger_ready", ledgerId: "2026-W51" }, url: "rift://ledger/2026-W51", screen: "Ledger", params: { ledgerId: "2026-W51" } },
  { target: { kind: "duel_result", duelId: "duel-11" }, url: "rift://duel/duel-11", screen: "Friends", params: { duelId: "duel-11" } },
];

test("every E11.R2 notification kind has a label, exact deep link and screen destination", () => {
  assert.deepEqual(samples.map((s) => s.target.kind), [...NOTIFICATION_KINDS]);
  for (const s of samples) {
    assert.ok(KIND_LABEL[s.target.kind].length > 0);
    assert.equal(deepLinkFor(s.target), s.url);
    assert.deepEqual(parseDeepLink(s.url), s.target);
    assert.deepEqual(routeForTarget(s.target), { screen: s.screen, params: s.params });
  }
});

test("deep links round-trip encoded ids and ignore query/hash suffixes", () => {
  const target = { kind: "rift_waiting", riftId: "room/sink 1" };
  const url = deepLinkFor(target);
  assert.equal(url, "rift://rift/room%2Fsink%201");
  assert.deepEqual(parseDeepLink(`${url}?from=push#top`), target);
});

test("malformed, blank or unknown deep links are rejected", () => {
  for (const bad of [
    "",
    "https://rift.app/rift/1",
    "rift://",
    "rift://rift",
    "rift://rift/",
    "rift://rift/%20%20",
    "rift://rift/a/b",
    "rift://unknown/123",
    "rift://proof/%E0%A4%A",
  ]) {
    assert.equal(parseDeepLink(bad), null, `expected null for ${bad}`);
  }
  assert.throws(() => deepLinkFor({ kind: "ledger_ready", ledgerId: "   " }));
});
