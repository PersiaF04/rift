import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import nextConfig from "../../apps/web/next.config.ts";
import { SharedLedgerView } from "../../apps/web/src/components/SharedLedgerView.ts";
import { createReplayLedgerProvider } from "../../apps/web/src/ledger/replay.ts";
import { runAxe } from "./axe-helper.mjs";

const scenarios = ["ready", "expired", "loading", "error", "offline"];

test("axe passes with zero violations on every W4 shared Ledger state", async () => {
  const provider = createReplayLedgerProvider();
  for (const scenario of scenarios) {
    const initialState = await provider.load("week-2026-w49-solo", scenario);
    const html = renderToStaticMarkup(createElement("main", null, createElement(SharedLedgerView, { token: "week-2026-w49-solo", initialState })));
    const violations = await runAxe(html);
    assert.deepEqual(violations, [], `axe violations in scenario "${scenario}": ${JSON.stringify(violations)}`);
  }
});

test("active W4 Ledger has one primary CTA (Get RIFT), panels, impact lettering, and one-tap Report", async () => {
  const initialState = await createReplayLedgerProvider().load("week-2026-w49-solo");
  const html = renderToStaticMarkup(createElement(SharedLedgerView, { token: "week-2026-w49-solo", initialState }));
  assert.equal((html.match(/ledger-primary/g) ?? []).length, 1);
  assert.match(html, /Get RIFT/);
  assert.match(html, /RIFT SEALED!/);
  assert.match(html, /RANK UP!/);
  assert.match(html, />Report<\/button>/);
  assert.doesNotMatch(html, /<textarea|<input/i);
});

test("expired W4 page renders alert, Get RIFT CTA, zero panels, and zero owner handle", async () => {
  const initialState = await createReplayLedgerProvider().load("revoked-link");
  const html = renderToStaticMarkup(createElement(SharedLedgerView, { token: "revoked-link", initialState }));
  assert.match(html, /role="alert"/);
  assert.match(html, /This Ledger link has expired/);
  assert.match(html, /Get RIFT/);
  assert.doesNotMatch(html, /persia|RIFT SEALED|Weekly Ledger panels/i);
});

test("next.config.ts attaches no-store, noindex and no-referrer headers on /ledger/:path* and builds cleanly", { timeout: 60_000 }, async () => {
  const rules = await nextConfig.headers();
  const ledgerRule = rules.find((r) => r.source === "/ledger/:path*");
  assert.ok(ledgerRule);
  const map = Object.fromEntries(ledgerRule.headers.map((x) => [x.key, x.value]));
  assert.equal(map["Cache-Control"], "no-store");
  assert.equal(map["X-Robots-Tag"], "noindex, nofollow, noarchive");
  assert.equal(map["Referrer-Policy"], "no-referrer");
  execFileSync("npm", ["run", "build", "--workspace", "@rift/web"], { stdio: "pipe" });
});
