import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  deepLinkFor, isQuietHour, notificationKinds, parseDeepLink, routeForTarget, validateNotificationSettings,
} from "../../apps/mobile/src/notifications/deepLinks.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });

test("every E11.R2 kind round-trips through deepLinkFor and parseDeepLink to its exact screen", () => {
  const cases = [
    [{ kind: "rota_turn", householdId: "flat-3", day: 2 }, { name: "RotaWeek", params: { householdId: "flat-3", day: 2 } }],
    [{ kind: "rota_turn", householdId: "flat-3" }, { name: "RotaWeek", params: { householdId: "flat-3" } }],
    [{ kind: "rift_waiting", riftId: "rift-sink" }, { name: "RiftWindow", params: { riftId: "rift-sink" } }],
    [{ kind: "proof_judged", proofId: "proof-42" }, { name: "Result", params: { proofId: "proof-42" } }],
    [{ kind: "appeal_outcome", proofId: "proof-42", appealId: "appeal-7" }, { name: "Result", params: { proofId: "proof-42", appealId: "appeal-7" } }],
    [{ kind: "rank_up", rank: "D" }, { name: "RankUp", params: { rank: "D" } }],
    [{ kind: "ledger_ready", ledgerId: "2026-W49" }, { name: "Ledger", params: { ledgerId: "2026-W49" } }],
    [{ kind: "duel_result", duelId: "duel-9" }, { name: "Friends", params: { duelId: "duel-9" } }],
    [{ kind: "spot_check", householdId: "flat-3", proofId: "proof-42" }, { name: "SpotCheck", params: { householdId: "flat-3" } }],
  ];
  assert.deepEqual(new Set(cases.map(([t]) => t.kind)), new Set(notificationKinds.map((k) => k.kind)));
  for (const [target, expected] of cases) {
    assert.deepEqual(routeForTarget(target), expected, target.kind);
    assert.deepEqual(parseDeepLink(deepLinkFor(target)), expected, target.kind);
  }
});

test("shorthand entity deep links open the exact Rift, proof, appeal, Ledger, rota, rank-up or duel", () => {
  const links = [
    ["rift://rift/rift-desk", { name: "RiftWindow", params: { riftId: "rift-desk" } }],
    ["rift://proof/proof-42", { name: "Result", params: { proofId: "proof-42" } }],
    ["rift://appeal/proof-42/appeal-7", { name: "Result", params: { proofId: "proof-42", appealId: "appeal-7" } }],
    ["rift://ledger/2026-W49", { name: "Ledger", params: { ledgerId: "2026-W49" } }],
    ["rift://rota/flat-3?day=4", { name: "RotaWeek", params: { householdId: "flat-3", day: 4 } }],
    ["rift://rank-up/A", { name: "RankUp", params: { rank: "A" } }],
    ["rift://duel/duel-9", { name: "Friends", params: { duelId: "duel-9" } }],
    ["rift://spot/flat-3", { name: "SpotCheck", params: { householdId: "flat-3" } }],
  ];
  for (const [url, expected] of links) assert.deepEqual(parseDeepLink(url), expected, url);
  for (const bad of ["not a url", "https://rift.app/rift/1", "rift://unknown/1", "rift://rift/", "rift://result", "rift://ledger", "rift://rank-up/Z", "rift://rota/flat-3?day=9", "rift://rift/bad%20id", "rift://appeal/only-one"]) {
    assert.equal(parseDeepLink(bad), null, bad);
  }
});

test("quiet hours handle overnight and daytime spans, and settings validation enforces bounds", () => {
  const overnight = { enabled: true, startHour: 22, endHour: 8 };
  assert.equal(isQuietHour(23, overnight), true);
  assert.equal(isQuietHour(7, overnight), true);
  assert.equal(isQuietHour(8, overnight), false);
  assert.equal(isQuietHour(23, { ...overnight, enabled: false }), false);
  assert.equal(isQuietHour(14, { enabled: true, startHour: 13, endHour: 15 }), true);

  const base = { quietHours: overnight, weeklyCap: 14, smartSend: true, kinds: Object.fromEntries(notificationKinds.map((k) => [k.kind, true])) };
  assert.equal(validateNotificationSettings(base), null);
  assert.match(validateNotificationSettings({ ...base, quietHours: { ...overnight, startHour: 24 } }), /0 and 23/);
  assert.match(validateNotificationSettings({ ...base, weeklyCap: 51 }), /0 and 50/);
});

test("replay serves inbox and notification settings, and saveNotificationSettings is idempotent", async () => {
  const p = replay("normal");
  assert.ok((await p.getInbox()).value.length >= 3);
  assert.deepEqual((await replay("empty").getInbox()).value, []);
  assert.deepEqual(await replay("offline").getInbox(), { ok: false, error: { kind: "offline" } });
  const initial = (await p.getNotificationSettings()).value;
  const key = randomUUID();
  assert.equal((await p.saveNotificationSettings({ ...initial, weeklyCap: 7, smartSend: false }, key)).value.weeklyCap, 7);
  await p.saveNotificationSettings({ ...initial, weeklyCap: 20 }, randomUUID());
  assert.equal((await p.saveNotificationSettings({ ...initial, weeklyCap: 7, smartSend: false }, key)).value.weeklyCap, 7);
  assert.equal((await p.getNotificationSettings()).value.weeklyCap, 20);
});

test("long hosts take a query id, short hosts only a path id, and unknown or prototype hosts open nothing", () => {
  const links = [
    ["rift://rift-window?riftId=rift-desk", { name: "RiftWindow", params: { riftId: "rift-desk" } }],
    ["rift://RESULT?proofId=p1&appealId=a1", { name: "Result", params: { proofId: "p1", appealId: "a1" } }],
    ["rift://rota-week?householdId=flat-3", { name: "RotaWeek", params: { householdId: "flat-3" } }],
    ["rift://rota-week/flat-3?day=0", { name: "RotaWeek", params: { householdId: "flat-3", day: 0 } }],
    ["rift://ledger?ledgerId=2026-W49", { name: "Ledger", params: { ledgerId: "2026-W49" } }],
    ["rift://rank-up?rank=S", { name: "RankUp", params: { rank: "S" } }],
    ["rift://friends?duelId=duel-9", { name: "Friends", params: { duelId: "duel-9" } }],
    ["rift://spot-check?householdId=flat-3", { name: "SpotCheck", params: { householdId: "flat-3" } }],
  ];
  for (const [url, expected] of links) assert.deepEqual(parseDeepLink(url), expected, url);
  const bad = [
    "rift://rift?riftId=rift-desk", "rift://proof?proofId=p1", "rift://duel?duelId=d1", "rift://spot?householdId=h1", "rift://rota?householdId=h1",
    "rift://proof/p1?appealId=bad%20id", "rift://rota/flat-3?day=-1", "rift://rota/flat-3?day=1.5",
    "rift://constructor/1", "rift://__proto__/1", "rift://tostring/1",
  ];
  for (const url of bad) assert.equal(parseDeepLink(url), null, url);
});
