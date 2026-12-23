import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { statAccessibilityLabel, statGuide, statOrder, statusView } from "../../apps/mobile/src/progression/status.ts";

const baseStats = { discipline: 3, focus: 2, order: 4, knowledge: 1, vitality: 2 };

test("the empty-state stat guide explains all five stats for new players", () => {
  const guide = statGuide();
  assert.deepEqual(guide.map((g) => g.stat), [...statOrder]);
  for (const g of guide) {
    assert.ok(g.name.length > 0 && g.meaning.length > 10, g.stat);
    assert.match(g.accessibilityLabel, new RegExp(`^${g.name}\\. `));
  }
});

test("VoiceOver stat labels read the stat name, value, scale and meaning", () => {
  assert.match(statAccessibilityLabel("order", 4, 20), /^Order, 4 of 20\. .*rooms and rotas/i);
});

test("statusView marks 0-XP players as new, and gates Rank Trial by eligibility or open trial", () => {
  const zero = { discipline: 0, focus: 0, order: 0, knowledge: 0, vitality: 0 };
  assert.equal(statusView({ rank: "E", xp: 0, xpToNextRank: 500, stats: zero, trialEligible: false }).isNewPlayer, true);
  assert.equal(statusView({ rank: "E", xp: 120, xpToNextRank: 380, stats: baseStats, trialEligible: false }).trialAction.enabled, false);
  assert.equal(statusView({ rank: "E", xp: 500, xpToNextRank: 0, stats: baseStats, trialEligible: true }).trialAction.label, "Start Rank Trial");
  assert.equal(statusView({ rank: "E", xp: 500, xpToNextRank: 0, stats: baseStats, trialEligible: false, openTrial: true }).trialAction.label, "Resume Rank Trial");
  const max = statusView({ rank: "S", xp: 5000, xpToNextRank: 0, stats: baseStats, trialEligible: false });
  assert.equal(max.trialAction.enabled, false);
  assert.match(max.xpLine, /Max rank reached/);
});

test("StatusScreen frames rank, attributes and clears in System panels and explains the trial before its button", () => {
  const src = readFileSync("apps/mobile/src/screens/StatusScreen.tsx", "utf8");
  for (const key of ["kicker", "attributesKicker", "clearsKicker"]) assert.ok(src.includes(`<SystemPanel kicker={t('status.${key}')}`), key);
  assert.ok(src.indexOf("{view.trialAction.note}") < src.indexOf("<Button label={view.trialAction.label}"));
});
