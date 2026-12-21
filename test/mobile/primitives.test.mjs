import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { motion, rankColors, rankMarkSize } from "../../apps/mobile/src/theme/tokens.ts";
import { alertAnnouncement, heroRankReveal, panelTag, rankMarkSpec } from "../../apps/mobile/src/ui/primitives.ts";
test("RankMark specs map E–S to distinct rank colours and non-colour tier frames", () => {
  const ranks = ["E", "D", "C", "B", "A", "S"];
  const specs = ranks.map(rankMarkSpec);
  assert.deepEqual(specs.map((s) => s.accent), ranks.map((r) => rankColors[r]));
  assert.deepEqual(specs.map((s) => s.borderWidth), [1, 1, 2, 2, 2, 2]);
  assert.deepEqual(specs.map((s) => s.doubleFrame), [false, false, false, false, true, true]);
  assert.equal(specs[5].label, "Rank S");
});
test("SystemPanel tag and SystemAlert announcement format Keeper headers", () => {
  assert.equal(panelTag("system"), "[ SYSTEM ]");
  assert.equal(panelTag(undefined), undefined);
  assert.equal(alertAnnouncement("Rift opened"), "SYSTEM. Rift opened");
  assert.equal(alertAnnouncement("Rank C reached", "RANK UP"), "RANK UP. Rank C reached");
});
test("Manhwa System primitives export SystemPanel, RankMark, StatRow, PrimaryButton, GhostButton, SystemAlert", () => {
  assert.match(readFileSync("apps/mobile/src/ui/SystemPanel.tsx", "utf8"), /export function SystemPanel/);
  assert.match(readFileSync("apps/mobile/src/ui/RankMark.tsx", "utf8"), /export function RankMark/);
  assert.match(readFileSync("apps/mobile/src/ui/StatRow.tsx", "utf8"), /export function StatRow/);
  assert.match(readFileSync("apps/mobile/src/ui/SystemAlert.tsx", "utf8"), /export function SystemAlert/);
  const buttons = readFileSync("apps/mobile/src/ui/Button.tsx", "utf8");
  assert.match(buttons, /export function PrimaryButton/);
  assert.match(buttons, /export function GhostButton/);
});
test("heroRankReveal uses token timing for full motion and zero travel/scale for reduced motion", () => {
  for (const dim of Object.values(rankMarkSize)) assert.equal(dim % 4, 0);
  assert.ok(rankMarkSize.hero > rankMarkSize.md);
  const full = heroRankReveal(false);
  assert.equal(full.durationMs, motion.duration.slow);
  assert.equal(full.from.opacity, 0);
  assert.deepEqual(full.to, { opacity: 1, scale: 1, translateY: 0 });
  const reduced = heroRankReveal(true);
  assert.equal(reduced.durationMs, 0);
  assert.deepEqual(reduced.from, { opacity: 1, scale: 1, translateY: 0 });
});
