import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { toneCopy, toneOptions } from "../../apps/mobile/src/keeper/settings.ts";

test("toneOptions lists every tone once, with its sample line, and checks only the chosen one", () => {
  const opts = toneOptions("encouraging");
  assert.deepEqual(opts.map((o) => [o.tone, o.checked]), [["strict", false], ["encouraging", true]]);
  assert.equal(opts[1].sample, toneCopy.encouraging.sample);
  assert.deepEqual(toneOptions("strict").filter((o) => o.checked).map((o) => o.tone), ["strict"]);
});

test("KeeperSettingsScreen frames tone and quiet hours in SystemPanels with Save as the one primary action", () => {
  const screen = readFileSync("apps/mobile/src/screens/KeeperSettingsScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.equal(screen.match(/<SystemPanel\b/g)?.length, 2);
  assert.equal(screen.match(/<PrimaryButton\b/g)?.length, 1);
  assert.match(screen, /accessibilityRole="radiogroup"/);
  assert.match(screen, /accessibilityRole="radio" accessibilityState=\{\{ checked: o\.checked \}\}/);
  assert.doesNotMatch(screen, /\(selected\)|keeper\.selected/, "selection is a radio state, not a label suffix");
  for (const key of ["keeper.toneKicker", "keeper.quietKicker", "keeper.quietTitle"]) assert.match(en, new RegExp(`'${key.replace(".", "\\.")}'`));
});

test("KeeperSettingsScreen blocks Save while saving or invalid and shows the validation error before any save note", () => {
  const screen = readFileSync("apps/mobile/src/screens/KeeperSettingsScreen.tsx", "utf8");
  assert.match(screen, /<PrimaryButton label=\{saving \? t\('keeper\.saving'\) : t\('route\.KeeperSettings\.primary'\)\} disabled=\{saving \|\| !!invalid\}/);
  assert.match(screen, /accessibilityLiveRegion="polite">\{invalid \?\? note\}<\/Text>/);
  assert.match(screen, /if \(!draft \|\| invalid\) return;/, "save() refuses an invalid draft too");
});
