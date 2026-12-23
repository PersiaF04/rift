import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { rotaView } from "../../apps/mobile/src/house/rotaView.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const household = async () => (await createReplayProvider({ sleep: () => Promise.resolve() }).getHousehold()).value;

test("rotaView derives a seven-day week, swap partners and the claim-conflict note from the household", async () => {
  const house = await household();
  const view = rotaView(house);
  assert.equal(view.week.length, 7);
  assert.ok(view.peers.length > 0 && view.peers.every((m) => m.id !== house.me), "you are never your own swap partner");
  assert.equal(view.peer, view.peers[0], "the first partner is picked until you choose");
  assert.equal(rotaView(house, view.peers.at(-1).id).peer, view.peers.at(-1));
  assert.match(view.conflictNote, /^\w+ claimed it first: (Mon|Tue|Wed|Thu|Fri|Sat|Sun), \w+\. Pick another day\.$/);
  assert.equal(rotaView({ ...house, claims: [] }).conflictNote, undefined, "no claims, no conflict");
});

test("rotaView is empty until the household loads", () => {
  assert.deepEqual(rotaView(null), { week: [], peers: [], peer: undefined, incoming: [], conflictNote: undefined });
});

test("only a claim conflict renders as an alert; routine status stays a caption that useAnnounce speaks once", () => {
  const screen = readFileSync("apps/mobile/src/screens/RotaWeekScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.match(screen, /<RotaAlert note=\{conflictNote\} \/>/);
  assert.doesNotMatch(screen, /<RotaAlert note=\{[^}]*status/);
  assert.match(screen, /useAnnounce\(status\)/);
  assert.match(en, /'rota\.kicker':\s*'HOUSEHOLD \/\/ ROTA'/);
});
