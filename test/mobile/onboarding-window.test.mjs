import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { t } from "../../apps/mobile/src/i18n/index.ts";

const screen = readFileSync("apps/mobile/src/screens/WelcomeScreen.tsx", "utf8");
const frame = readFileSync("apps/mobile/src/onboarding/OnboardingWindow.tsx", "utf8");

test("the window replaces the stock header, so steps after the first offer their own way back", () => {
  assert.match(screen, /setOptions\(\{ headerShown: false \}\)/);
  assert.match(screen, /const back = n && n > 1 && navigation\.canGoBack\(\) \? \(\) => navigation\.goBack\(\) : undefined;/);
  assert.match(screen, /<OnboardingWindow [^\n]*onBack=\{back\}/);
  assert.match(frame, /\{onBack \? \(\s*<Pressable accessibilityRole="button" accessibilityLabel=\{t\('common\.back'\)\} onPress=\{onBack\}/);
  assert.equal(t("common.back"), "Back");
});

test("step progress is announced as a progress bar with its position", () => {
  assert.match(frame, /accessibilityRole="progressbar" accessibilityLabel=\{step\.label\}/);
  assert.match(frame, /accessibilityValue=\{\{ min: 1, max: step\.m, now: step\.n \}\}/);
});

test("the rank copy says the starting rank once and carries no brackets", () => {
  assert.equal(t("welcome.startingRank"), "STARTING RANK");
  assert.doesNotMatch(t("welcome.rankHint"), /Rank E/);
});
