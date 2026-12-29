import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { billingModeFor } from "../../apps/mobile/src/billing/mode.ts";
import { en } from "../../apps/mobile/src/i18n/en.ts";

// Proves the mode switch and that the HTTP paywall's view offers no purchase path.
// Doesn't prove rendering on a device: there is no React Native renderer in these tests.

test("only the replay backend keeps the sandbox store; http and an unset provider are read-only", () => {
  assert.equal(billingModeFor("replay"), "sandbox");
  assert.equal(billingModeFor("http"), "read-only");
  assert.equal(billingModeFor(undefined), "read-only");
  assert.equal(billingModeFor(""), "read-only");
});

const source = (file) => readFileSync(`apps/mobile/src/${file}`, "utf8");
const block = (code, start) => {
  const from = code.indexOf(start);
  assert.notEqual(from, -1, `${start} not found`);
  return code.slice(from, code.indexOf("\n}\n", from));
};

test("ReadOnlyOffer shows the offer, tiers and Stay on Free, with no Subscribe or Restore", () => {
  const offer = block(source("screens/SubscriptionScreen.tsx"), "export function ReadOnlyOffer(");
  assert.match(offer, /view\.priceLine/);
  assert.match(offer, /view\.trialTerms/);
  assert.match(offer, /<TierPanel view=\{view\} \/>/);
  assert.match(offer, /t\('paywall\.readOnlyNote'\)/);
  assert.match(offer, /t\('paywall\.stayFree'\)/);
  assert.doesNotMatch(offer, /subscription\.(subscribe|restore)|layer\.|purchase|onBuy|onRestore/);
});

test("PaywallScreen gives the read-only mode ReadOnlyOffer and keeps subscribed previews to the sandbox", () => {
  const paywall = source("screens/PaywallScreen.tsx");
  assert.match(paywall, /import \{ billingMode, provider \} from '\.\.\/providers\/index\.ts'/);
  assert.match(paywall, /if \(billingMode === 'read-only'\) return <ReadOnlyOffer offer=\{state\.data\} onStayFree=\{stayFree\} \/>;/);
  assert.match(paywall, /const activePreview = billingMode === 'sandbox' && \(/);
  assert.ok(paywall.indexOf("<ReadOnlyOffer") < paywall.indexOf("<SubscriptionScreen"), "read-only check runs before the store screen");
  assert.match(source("providers/index.ts"), /export const billingMode: BillingMode = billingModeFor\(extra\.providers\);/);
});

test("the read-only note says nothing is charged, with no urgency or shaming", () => {
  const note = en["paywall.readOnlyNote"];
  assert.match(note, /Nothing can be bought or charged/);
  assert.match(note, /free play keeps working/);
  assert.doesNotMatch(note, /limited time|hurry|act now|miss out|lose your/i);
});
