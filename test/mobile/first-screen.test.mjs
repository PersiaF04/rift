import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { firstScreen, welcomeContent } from "../../apps/mobile/src/screens/content.ts";
import { initialRoute } from "../../apps/mobile/src/navigation/routes.ts";

// The automated half of the 10-second test (docs/first-playable.md): the first screen
// must answer what it is, who it is for and what to tap first, as BRIEF.md puts it.
// RootNavigator renders `initialRoute` with WelcomeScreen, which draws welcomeContent.

test("the first screen opens on step 1 of onboarding, not a blank or a login", () => {
  assert.equal(initialRoute, "Welcome");
  const first = firstScreen();
  assert.equal(first.header, "Welcome");
  assert.match(first.step, /^Step 1 of \d$/);
});

test("what is it: a real-life game of real chores and real proof, opened by the Keeper as Rifts", () => {
  const { title, body } = firstScreen();
  assert.match(title, /chores/i);
  assert.match(title, /proof/i);
  assert.match(body, /\bgame\b/i);
  assert.match(body, /\bKeeper\b/);
  assert.match(body, /\bRifts?\b/);
});

test("who is it for: a player with work waiting in their own rooms", () => {
  assert.match(firstScreen().body, /\byour rooms\b/);
});

test("what to tap first: one primary action, Start, that leads into onboarding", () => {
  const { primary, next } = firstScreen();
  assert.equal(primary, "Start");
  assert.deepEqual(next, { name: "Welcome", params: { page: 2 } });
});

test("the only other action skips straight into the tutorial Rift", () => {
  const { secondary, skip } = firstScreen();
  assert.match(secondary, /tutorial Rift/);
  assert.equal(skip.name, "Tutorial");
});

test("one tap on names the E to S progression", () => {
  const second = welcomeContent("Welcome", 2);
  assert.match(second.title, /rank up/i);
  assert.match(second.body, /E to S/);
});

test("WelcomeScreen renders the Manhwa System game frame with RankMark, StatRow and one primary plus a quiet skip link", () => {
  const src = readFileSync("apps/mobile/src/screens/WelcomeScreen.tsx", "utf8");
  for (const sym of ["SystemPanel", "RankMark", "StatRow", "PrimaryButton", "OnboardingWindow", "useReducedMotion", "useSafeAreaInsets", "heroRankReveal"]) {
    assert.match(src, new RegExp(`\\b${sym}\\b`), `WelcomeScreen missing ${sym}`);
  }
  assert.match(src, /<RankMark\s+rank=\{rank\}\s+size="hero"\s+glowing\s*\/>/);
  assert.match(src, /<Button variant="link" label=\{secondary\}/);
  assert.doesNotMatch(src, /GhostButton/);
  assert.match(src, /setOptions\(\{ headerShown: false \}\)/);
  assert.match(src, /const back = n && n > 1 && navigation\.canGoBack\(\) \? \(\) => navigation\.goBack\(\) : undefined;[\s\S]*onBack=\{back\}/);
  assert.match(readFileSync("apps/mobile/src/i18n/en.ts", "utf8"), /'welcome\.rankHint': 'Clear Rifts to climb\.'/);
  const frame = readFileSync("apps/mobile/src/onboarding/OnboardingWindow.tsx", "utf8");
  assert.match(frame, /onBack \? \(\s*<Pressable accessibilityRole="button" accessibilityLabel=\{t\('common\.back'\)\} onPress=\{onBack\}/);
  assert.match(frame, /accessibilityRole="progressbar" accessibilityLabel=\{step\.label\}\s*accessibilityValue=\{\{ min: 1, max: step\.m, now: step\.n \}\}/);
});
