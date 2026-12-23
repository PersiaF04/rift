import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("SubscriptionScreen wraps billing, tier comparison and two-tap cancel in SystemPanel with i18n copy", () => {
  const screen = readFileSync("apps/mobile/src/screens/SubscriptionScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.match(screen, /<SystemPanel\b[^>]*kicker=\{t\('subscription\.kicker'\)\}/);
  assert.match(screen, /<SystemPanel\b[^>]*kicker=\{t\('subscription\.tiersKicker'\)\}/);
  assert.match(screen, /<SystemPanel\b[^>]*kicker=\{t\('subscription\.manageKicker'\)\}/);
  assert.match(screen, /label=\{t\('subscription\.subscribe'\)\}/);
  assert.match(screen, /label=\{t\('subscription\.restore'\)\}/);
  assert.match(en, /'subscription\.kicker':\s*'SUBSCRIPTION'/);
  assert.match(en, /'subscription\.cancelTerms':\s*'Cancel in two taps/);
  assert.match(en, /'subscription\.paidItems':.*Unlimited households/);
  assert.match(en, /'subscription\.freeItems':.*One household/);
});

test("PaywallScreen wraps non-ready states in SystemPanel and wires SubscriptionScreen for S25 states", () => {
  const paywall = readFileSync("apps/mobile/src/screens/PaywallScreen.tsx", "utf8");
  assert.match(paywall, /<SystemPanel\b[^>]*kicker=\{t\('subscription\.kicker'\)\}/);
  assert.match(paywall, /<SubscriptionScreen\b/);
  assert.match(paywall, /confirming-cancel/);
  assert.match(paywall, /'active'/);
});
