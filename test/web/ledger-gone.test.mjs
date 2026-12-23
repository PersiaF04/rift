import { test } from "node:test";
import assert from "node:assert/strict";
import { isReplayMode, pickScenario } from "../../apps/web/src/ledger/scenario.ts";
import { createReplayLedgerProvider, selectLedgerProvider } from "../../apps/web/src/ledger/replay.ts";
import { decideLedgerRoute, decodeToken } from "../../apps/web/src/ledger/gate.ts";
import { httpStatusFor } from "../../apps/web/src/ledger/state.ts";
import { renderLedgerOgSvg } from "../../apps/web/src/ledger/og.ts";

const GONE = { action: "rewrite", pathname: "/ledger/gone", status: 410 };

test("expired, revoked and unknown tokens are all 410; ready token is 200 (no auth input needed)", async () => {
  const p = createReplayLedgerProvider();
  for (const t of ["expired-link", "revoked-link", "unknown"]) assert.equal(httpStatusFor(await p.load(t, "ready")), 410);
  assert.equal(httpStatusFor(await p.load("week-2026-w49-solo", "ready")), 200);
});

test("proxy decision rewrites gone links to the 410 view and passes live ones through", async () => {
  const p = createReplayLedgerProvider();
  for (const t of ["expired-link", "revoked-link", "unknown"]) assert.deepEqual(await decideLedgerRoute(`/ledger/${t}`, p), GONE);
  assert.deepEqual(await decideLedgerRoute("/ledger/week-2026-w49-solo", p), { action: "next" });
});

test("a malformed escape is a 410, never a thrown URIError", async () => {
  assert.equal(decodeToken("/ledger/%E0%A4%A"), null);
  assert.deepEqual(await decideLedgerRoute("/ledger/%E0%A4%A", createReplayLedgerProvider()), GONE);
});

test("the /ledger/gone sentinel itself answers 410, without a provider lookup", async () => {
  const provider = { load: () => assert.fail("sentinel must not be looked up") };
  assert.deepEqual(await decideLedgerRoute("/ledger/gone", provider), GONE);
});

test("?state= preview is honoured only under replay provider", () => {
  assert.equal(pickScenario("expired", {}), "expired");
  assert.equal(pickScenario("expired", { RIFT_PROVIDERS: "live" }), "ready");
  assert.equal(pickScenario("bogus", {}), "ready");
});

test("pickScenario and selectLedgerProvider share one replay default", () => {
  assert.equal(isReplayMode({}), true);
  assert.equal(isReplayMode({ RIFT_PROVIDERS: "Replay" }), true);
  assert.equal(isReplayMode({ RIFT_PROVIDERS: "live" }), false);
  assert.ok(selectLedgerProvider({}));
  assert.throws(() => selectLedgerProvider({ RIFT_PROVIDERS: "live" }), /Unsupported RIFT_PROVIDERS mode/);
});

test("OG card omits owner handle", async () => {
  const s = await createReplayLedgerProvider().load("week-2026-w49-solo");
  assert.doesNotMatch(renderLedgerOgSvg(s.ledger), /@persia/);
});
