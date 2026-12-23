import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const screen = readFileSync("apps/mobile/src/screens/RotaWeekScreen.tsx", "utf8");
const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");

test("RotaWeekScreen frames the 7-day rota and swap offers in SystemPanels with in-world kickers", () => {
  assert.match(screen, /<SystemPanel kicker=\{t\('rota\.kicker'\)\}>/);
  assert.match(screen, /<SystemPanel kicker=\{t\('rota\.offersKicker'\)\} accent>/);
  assert.match(en, /'rota\.kicker':\s*'HOUSEHOLD \/\/ ROTA'/);
  assert.match(en, /'rota\.offersKicker':\s*'SWAP OFFERS'/);
  assert.doesNotMatch(screen, /S14 \/\//, "no internal screen codes");
});

test("RotaWeekScreen shows a claim conflict as an alert strip outside the 7-day list", () => {
  const alertAt = screen.indexOf("<RotaAlert note={note} />");
  const weekAt = screen.indexOf("{week.map(");
  assert.ok(alertAt > 0 && weekAt > alertAt, "the conflict alert renders before, not inside, the day list");
  assert.match(screen, /<View accessibilityRole="alert"[^>]*style=\{\[styles\.alert\b/);
  assert.match(screen, /conflictNote: conflict \? `\$\{conflict\.first\.name\} claimed it first/);
});
