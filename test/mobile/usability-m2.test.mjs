import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import { destination, initialParams, linking } from "../../apps/mobile/src/navigation/linking.ts";
import { copyFor, initialRoute, routes } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { recordings } from "../../apps/mobile/src/providers/replay/recordings.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const replay = (scenario = "normal", overrides = {}) =>
  createReplayProvider({ scenario, sleep: async () => {}, recordings: { ...recordings, ...overrides } });
const lens = () => createReplayLens();

// Walks primary taps from a starting route until `stopAt` (after at least one tap) or a dead end.
function walkPrimary(start, params, stopAt, maxTaps = 20) {
  let at = { name: start, params };
  const visited = [start];
  let taps = 0;
  while (taps < maxTaps) {
    const next = destination(at.name, at.params);
    if (!next) break;
    taps++;
    at = next;
    visited.push(at.name);
    if (at.name === stopAt) break;
  }
  return { visited, taps };
}

test("house lead social flow: idempotent house-chat opt-in plus 3-tap Household -> RotaWeek -> SpotCheck -> Household", async () => {
  const p = replay();
  const key = "33333333-3333-4333-8333-333333333333";
  const first = await p.setChatOptIn(true, key);
  const retried = await p.setChatOptIn(true, key);
  assert.equal(first.ok && first.value.chatOptIn, true);
  assert.equal(retried.ok && retried.value.chatOptIn, true);
  const walk = walkPrimary("Household", undefined, "Household");
  assert.deepEqual(walk.visited, ["Household", "RotaWeek", "SpotCheck", "Household"]);
  assert.equal(walk.taps + 1, 4);
});

test("housemate social flow: 2 taps from Invite to RotaWeek with claim conflict copy", async () => {
  const walk = walkPrimary("Invite", undefined, "RotaWeek");
  assert.deepEqual(walk.visited, ["Invite", "Household", "RotaWeek"]);
  assert.equal(walk.taps, 2);
  const invite = await loadScreen("Invite", replay(), lens());
  assert.equal(invite.kind, "ready");
  assert.match(invite.data.lines[0], /FLAT3-7Q2K/);
  const rota = await loadScreen("RotaWeek", replay(), lens());
  assert.equal(rota.kind, "ready");
  assert.match(rota.data.lines.at(-1), /Sam claimed it first/);
});

test("returning player social states: Household empty/offline and expired Invite render designed copy", async () => {
  assert.equal((await loadScreen("Household", replay("empty"), lens())).kind, "empty");
  assert.equal((await loadScreen("Household", replay("offline"), lens())).kind, "offline");
  assert.match(copyFor("Household").empty.title, /Invite your house/);
  const expired = await loadScreen("Invite", replay("normal", {
    household: { ...recordings.household, invite: { ...recordings.household.invite, expired: true } },
  }), lens());
  assert.equal(expired.kind, "ready");
  assert.match(expired.data.lines[0], /expired/i);
});

test("recorded M2 P0/P1 findings match main (S18/S19/W3/W4 open, S20 landed via #355, social routes isolated)", () => {
  const ids = new Set(routes.map((r) => r.id));
  for (const missing of ["S18", "S19"]) {
    assert.equal(ids.has(missing), false, `${missing} landed — re-run M2 usability pass and update docs/design/usability/m2.md`);
  }
  // Finding #2 screen/route half RESOLVED by #355 (S20 Friends landed); primary-nav reachability stays open.
  assert.equal(ids.has("S20"), true, "finding #2 regressed: S20 Friends route resolved by #355 is missing");
  const paths = new Set(Object.values(linking.config.screens).map((s) => s.path));
  for (const slug of ["ledger", "echo-gallery"]) {
    assert.equal(paths.has(slug), false, `/${slug} linked — update docs/design/usability/m2.md`);
  }
  assert.equal(paths.has("friends"), true, "finding #2 regressed: /friends deep link resolved by #355 is missing");
  assert.equal(existsSync("apps/web/src/app/domain"), false, "W3 Domain viewer landed — update docs/design/usability/m2.md");
  assert.equal(existsSync("apps/web/src/app/ledger"), false, "W4 Shared Ledger landed — update docs/design/usability/m2.md");
  const reachable = new Set([
    ...walkPrimary(initialRoute, initialParams, "Tutorial").visited,
    ...walkPrimary("Home", undefined, "Home").visited,
  ]);
  for (const isolated of ["Household", "RotaWeek", "Invite", "SpotCheck", "Friends"]) {
    assert.equal(reachable.has(isolated), false, `${isolated} became reachable — update docs/design/usability/m2.md`);
  }
});

test("M2 usability report exists with 10-second test, all four personas, M2 surfaces and ranked findings", () => {
  const md = readFileSync("docs/design/usability/m2.md", "utf8");
  assert.match(md, /10-second test/i);
  assert.match(md, /RESOLVED by #355/i);
  for (const persona of ["Grinder", "House lead", "Housemate", "Returning player"]) {
    assert.match(md, new RegExp(`\\b${persona}\\b`));
  }
  for (const surface of ["S18", "S19", "S20", "W3", "W4"]) assert.match(md, new RegExp(`\\b${surface}\\b`));
  for (const sev of ["P0", "P1", "P2"]) assert.match(md, new RegExp(`\\*\\*${sev}\\*\\*`));
});
