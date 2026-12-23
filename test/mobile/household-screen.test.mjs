import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const screen = readFileSync("apps/mobile/src/screens/HouseholdScreen.tsx", "utf8");
const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");

test("HouseholdScreen frames the house and house-chat opt-in in SystemPanel with in-world kickers", () => {
  assert.match(screen, /<SystemPanel kicker=\{t\('household\.kicker'\)\} title=\{house\.name\}>/);
  assert.match(screen, /<SystemPanel kicker=\{t\('household\.chatKicker'\)\}><HouseChatToggle\b/);
  assert.match(en, /'household\.kicker':\s*'HOUSEHOLD'/);
  assert.match(en, /'household\.chatKicker':\s*'KEEPER \/\/ HOUSE CHAT'/);
  assert.doesNotMatch(en, /'household\.[a-zA-Z]*[kK]icker':\s*'S1\d/, "no internal screen codes in kickers");
});

test("HouseholdScreen links to Invite and Spot-check and sets a claim conflict apart as an alert", () => {
  assert.match(screen, /onPress=\{\(\) => onNav\('Invite'\)\}/);
  assert.match(screen, /label=\{t\('household\.spotCheck'\)\}[^>]*onPress=\{\(\) => onNav\('SpotCheck'\)\}/);
  assert.match(screen, /onNav=\{\(to\) => navigation\.navigate\(to\)\}/);
  assert.match(screen, /<View accessibilityRole="alert" style=\{\[styles\.alert\b[^>]*><Text variant="caption">\{t\('load\.conflict'/);
});
