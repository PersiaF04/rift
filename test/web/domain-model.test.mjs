import { test } from "node:test";
import assert from "node:assert/strict";
import { createReplayDomainProvider, selectDomainProvider } from "../../apps/web/src/domain/replay.ts";
import { buildShareUrl, describeDomainState, isDomainKind, primaryActionFor, progressPercent } from "../../apps/web/src/domain/state.ts";

test("replay provider loads recorded player and household Domains with Share as primary action", async () => {
  const provider = createReplayDomainProvider();
  const player = await provider.load("player", "persia");
  assert.equal(player.kind, "ready");
  assert.equal(player.profile.kind, "player");
  assert.equal(player.profile.rank, "D");
  assert.equal(primaryActionFor(player), "Share");

  const house = await provider.load("household", "flat-3");
  assert.equal(house.kind, "ready");
  assert.equal(house.profile.kind, "household");
  assert.equal(house.profile.members.length, 4);
  assert.equal(primaryActionFor(house), "Share");
});

test("private profile and not-found slugs resolve to designed states", async () => {
  const provider = createReplayDomainProvider();
  const priv = await provider.load("player", "alex-private");
  assert.equal(priv.kind, "private");
  const privCopy = describeDomainState(priv);
  assert.equal(privCopy.role, "status");
  assert.match(privCopy.title, /private/i);
  assert.match(privCopy.body, /Alex/);
  assert.equal(primaryActionFor(priv), "Back to RIFT");

  const missing = await provider.load("household", "ghost-house");
  assert.equal(missing.kind, "not_found");
  const missingCopy = describeDomainState(missing);
  assert.equal(missingCopy.role, "alert");
  assert.match(missingCopy.title, /not found/i);
  assert.match(missingCopy.body, /ghost-house/);
  assert.equal(primaryActionFor(missing), "Back to RIFT");
});

test("loading, error and offline scenarios return designed copy with words", async () => {
  const provider = createReplayDomainProvider();
  for (const scenario of ["loading", "error", "offline"]) {
    const state = await provider.load("player", "persia", scenario);
    assert.equal(state.kind, scenario);
    const copy = describeDomainState(state);
    assert.ok(copy.title.length > 0 && copy.body.length > 0 && primaryActionFor(state).length > 0);
  }
});

test("share URL, progress percent, kind guard and provider selection", () => {
  assert.equal(buildShareUrl("https://rift.game/", "player", "persia"), "https://rift.game/domain/player/persia");
  assert.equal(progressPercent(780, 720), 52);
  assert.equal(progressPercent(25000, 0), 100);
  assert.equal(isDomainKind("player"), true);
  assert.equal(isDomainKind("guild"), false);
  assert.ok(selectDomainProvider({}));
  assert.throws(() => selectDomainProvider({ RIFT_PROVIDERS: "unknown" }), /Unsupported/);
});
