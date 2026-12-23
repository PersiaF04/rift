import { test } from "node:test";
import assert from "node:assert/strict";
import { isGone, pickScenario } from "../../apps/web/src/ledger/scenario.ts";
import { createReplayLedgerProvider } from "../../apps/web/src/ledger/replay.ts";
import { httpStatusFor } from "../../apps/web/src/ledger/state.ts";
import { renderLedgerOgSvg } from "../../apps/web/src/ledger/og.ts";

test("expired, revoked and unknown tokens are all gone with 410; ready token is not (no auth input needed)", async () => {
  const p = createReplayLedgerProvider();
  for (const t of ["expired-link", "revoked-link", "unknown"]) {
    const s = await p.load(t, "ready");
    assert.equal(isGone(s), true);
    assert.equal(httpStatusFor(s), 410);
  }
  const ok = await p.load("week-2026-w49-solo", "ready");
  assert.equal(isGone(ok), false);
  assert.equal(httpStatusFor(ok), 200);
});

test("?state= preview is honoured only under replay provider", () => {
  assert.equal(pickScenario("expired", {}), "expired");
  assert.equal(pickScenario("expired", { RIFT_PROVIDERS: "live" }), "ready");
  assert.equal(pickScenario("bogus", {}), "ready");
});

test("OG card omits owner handle", async () => {
  const s = await createReplayLedgerProvider().load("week-2026-w49-solo");
  assert.doesNotMatch(renderLedgerOgSvg(s.ledger), /@persia/);
});
