import { test } from "node:test";
import assert from "node:assert/strict";
import { createReplayDomainProvider, selectDomainProvider } from "../../apps/web/src/domain/replay.ts";
import { buildDomainViewModel, buildShareUrl, primaryActionFor } from "../../apps/web/src/domain/state.ts";

test("player and household domains build ready view models with Share primary action", async () => {
  const player = await createReplayDomainProvider("player").load("kieran");
  assert.equal(primaryActionFor(player), "Share");
  const pvm = buildDomainViewModel(player);
  assert.equal(pvm.kind, "ready");
  assert.equal(pvm.subject, "player");
  assert.equal(pvm.rankLabel, "Rank C");
  assert.equal(pvm.stats.length, 5);
  assert.equal(pvm.shareUrl, buildShareUrl("kieran"));

  const house = await createReplayDomainProvider("household").load("elm-street");
  const hvm = buildDomainViewModel(house);
  assert.equal(hvm.kind, "ready");
  assert.equal(hvm.subject, "household");
  assert.match(hvm.fairnessSummary, /94% fair by effort/);
  assert.equal(hvm.members.length, 5);
});

test("private profile and not-found states return designed banners without leaking progress", async () => {
  const pvm = buildDomainViewModel(await createReplayDomainProvider("private").load("secret-user"));
  assert.equal(pvm.kind, "banner");
  assert.equal(pvm.banner.title, "This Domain is private");
  assert.equal(pvm.banner.primaryHref, "/");
  assert.doesNotMatch(JSON.stringify(pvm), /Rank|XP|discipline/i);

  const mvm = buildDomainViewModel(await createReplayDomainProvider("not_found").load("nobody"));
  assert.equal(mvm.kind, "banner");
  assert.equal(mvm.banner.role, "alert");
  assert.equal(mvm.banner.title, "Domain not found");
  assert.equal(mvm.banner.primaryHref, "/");
});

test("loading, error, offline, and RIFT_PROVIDERS selector behave as specified", async () => {
  const loading = buildDomainViewModel(await createReplayDomainProvider("loading").load("kieran"));
  assert.equal(loading.kind, "banner");
  assert.equal(loading.banner.isLoading, true);

  const err = buildDomainViewModel(await createReplayDomainProvider("error").load("kieran"));
  assert.equal(err.kind, "banner");
  assert.equal(err.banner.retryable, true);
  assert.equal(err.banner.primaryLabel, "Try again");

  const offline = buildDomainViewModel(await createReplayDomainProvider("offline").load("kieran"));
  assert.equal(offline.kind, "banner");
  assert.equal(offline.banner.title, "You're offline");

  assert.equal((await selectDomainProvider({}).load("elm-street")).kind, "ready");
  assert.throws(() => selectDomainProvider({ RIFT_PROVIDERS: "unknown" }), /Unsupported RIFT_PROVIDERS/);
});
