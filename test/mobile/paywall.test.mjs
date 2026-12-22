import { test } from "node:test";
import assert from "node:assert/strict";

import { auditPaywallCopy, paywallLines, paywallView } from "../../apps/mobile/src/paywall/paywall.ts";
import { copyFor } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { recordings } from "../../apps/mobile/src/providers/replay/recordings.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });

test("the replay paywall offer states clear price, trial terms and passes copy review", () => {
  const view = paywallView(recordings.paywall);
  assert.deepEqual(auditPaywallCopy(view, recordings.paywall), []);
  assert.equal(view.primaryAction, "Start trial");
  assert.equal(view.secondaryAction, "Stay on Free");
  assert.match(view.priceLine, /£4\.99 per month after 7-day free trial/);
  assert.match(view.trialTerms, /Cancel in two taps/);
});

test("an offer without a trial states direct billing and switches CTA to Subscribe", () => {
  const annual = { ...recordings.paywall, priceDisplay: "£39.99", period: "year", trialDays: 0 };
  const view = paywallView(annual);
  assert.deepEqual(auditPaywallCopy(view, annual), []);
  assert.equal(view.primaryAction, "Subscribe");
  assert.equal(view.priceLine, "£39.99 per year");
  assert.deepEqual(paywallLines(annual), [view.priceLine, view.trialTerms]);
});

test("copy review flags dark patterns and missing price or cancel terms", () => {
  const base = paywallView(recordings.paywall);
  assert.ok(auditPaywallCopy({ ...base, headline: "Limited time only" }, recordings.paywall).some((i) => /urgency/.test(i)));
  assert.ok(auditPaywallCopy({ ...base, secondaryAction: "No thanks, I don't want progress" }, recordings.paywall).some((i) => /confirmshaming/.test(i)));
  assert.ok(auditPaywallCopy({ ...base, priceLine: "Free trial" }, recordings.paywall).some((i) => /priceLine/.test(i)));
  assert.ok(auditPaywallCopy({ ...base, trialTerms: "Free for 7 days then £4.99 per month." }, recordings.paywall).some((i) => /cancel/.test(i)));
});

test("S25 reaches loading, store-unavailable and offline states with honest copy", async () => {
  const copy = copyFor("Paywall");
  assert.equal(copy.loading, "Price loading");
  assert.equal(copy.error.title, "Store unavailable");
  assert.match(copy.error.body, /Free play keeps working/);
  assert.deepEqual(await loadScreen("Paywall", replay("error")), { kind: "error", retryable: true });
  assert.deepEqual(await loadScreen("Paywall", replay("offline")), { kind: "offline" });
  const ready = await loadScreen("Paywall", replay("normal"));
  assert.equal(ready.kind, "ready");
  assert.equal(ready.data.lines[0], "£4.99 per month after 7-day free trial");
});
