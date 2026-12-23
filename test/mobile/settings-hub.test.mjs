import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("SettingsScreen uses an in-world kicker and links to KeeperSettings, ProfileSetup, and Privacy", () => {
  const screen = readFileSync("apps/mobile/src/screens/SettingsScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.match(en, /'settings\.kicker':\s*'SETTINGS'/);
  assert.doesNotMatch(en, /S22 \/\/ SETTINGS/);
  assert.match(screen, /<SwitchRow\b/);
  assert.match(screen, /<ListRow\b/);
  for (const dest of ["'KeeperSettings'", "'ProfileSetup'", "'Paywall'", "'Privacy'"]) {
    assert.ok(screen.includes(dest), `SettingsScreen missing link to ${dest}`);
  }
});
