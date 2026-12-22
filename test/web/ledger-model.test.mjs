import { test } from "node:test";
import assert from "node:assert/strict";
import { createReplayLedgerProvider, selectLedgerProvider } from "../../apps/web/src/ledger/replay.ts";
import {
  buildLedgerMetadata, buildLedgerOgUrl, describeLedgerState,
  httpStatusFor, primaryActionFor, W4_SECURITY_HEADERS,
} from "../../apps/web/src/ledger/state.ts";

test("replay provider opens active solo and household Ledgers logged out with Get RIFT primary action", async () => {
  const provider = createReplayLedgerProvider();
  const solo = await provider.load("week-2026-w49-solo");
  assert.equal(solo.kind, "ready");
  assert.equal(solo.ledger.rank, "D");
  assert.equal(solo.ledger.panels.length, 3);
  assert.equal(httpStatusFor(solo), 200);
  assert.equal(primaryActionFor(solo), "Get RIFT");
  const meta = buildLedgerMetadata(solo);
  assert.deepEqual(meta.robots, { index: false, follow: false });
  assert.equal(meta.openGraph?.images[0]?.url, buildLedgerOgUrl("week-2026-w49-solo"));
  const house = await provider.load("week-2026-w49-house");
  assert.equal(house.kind, "ready");
  assert.equal(house.ledger.panels[0].impactLabel, "HOUSE VICTORY!");
});

test("expired, revoked and unknown tokens resolve identically to 410 with zero owner or OG leak", async () => {
  const provider = createReplayLedgerProvider();
  for (const token of ["expired-link", "revoked-link", "unknown-token"]) {
    const state = await provider.load(token);
    assert.deepEqual(state, { kind: "expired" });
    assert.equal(httpStatusFor(state), 410);
    assert.equal(primaryActionFor(state), "Get RIFT");
    const copy = describeLedgerState(state);
    assert.equal(copy.role, "alert");
    assert.doesNotMatch(copy.body, /persia|revoked by/i);
    const meta = buildLedgerMetadata(state);
    assert.deepEqual(meta.robots, { index: false, follow: false });
    assert.equal("openGraph" in meta, false);
  }
});

test("loading, error, offline states, security headers, idempotent report and provider selection", async () => {
  const provider = createReplayLedgerProvider();
  for (const scenario of ["loading", "error", "offline"]) {
    const state = await provider.load("week-2026-w49-solo", scenario);
    assert.equal(state.kind, scenario);
    const copy = describeLedgerState(state);
    assert.ok(copy.title.length > 0 && copy.body.length > 0 && primaryActionFor(state).length > 0);
  }
  assert.equal(W4_SECURITY_HEADERS["Cache-Control"], "no-store");
  assert.equal(W4_SECURITY_HEADERS["X-Robots-Tag"], "noindex, nofollow, noarchive");
  assert.equal(W4_SECURITY_HEADERS["Referrer-Policy"], "no-referrer");
  const r1 = await provider.report("week-2026-w49-solo", "idem-1");
  const r2 = await provider.report("week-2026-w49-solo", "idem-1");
  assert.deepEqual(r1, r2);
  assert.ok(selectLedgerProvider({}));
  assert.throws(() => selectLedgerProvider({ RIFT_PROVIDERS: "bad" }), /Unsupported/);
});
