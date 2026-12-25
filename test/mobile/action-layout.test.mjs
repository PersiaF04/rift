import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { actionContent, actionFooter } from "../../apps/mobile/src/ui/actionLayout.ts";

const screen = (name) => readFileSync(`apps/mobile/src/screens/${name}.tsx`, "utf8");
const footerOf = (src) => {
  const body = /<ActionScroll>[\s\S]*<ActionFooter>([\s\S]*)<\/ActionFooter>[\s\S]*<\/ActionScroll>/.exec(src);
  assert.ok(body, "screen has no ActionFooter inside ActionScroll");
  return body[1];
};

test("action content fills the viewport, sinks its footer and never fixes a height that would clip Dynamic Type", () => {
  const content = actionContent(0);
  assert.equal(content.flexGrow, 1);
  assert.equal(actionFooter.marginTop, "auto");
  for (const key of ["height", "maxHeight", "overflow", "position"]) assert.ok(!(key in content) && !(key in actionFooter), key);
});

test("action content adds the home indicator inset below the last action", () => {
  assert.equal(actionContent(34).paddingBottom - actionContent(0).paddingBottom, 34);
  assert.ok(actionContent(0).paddingBottom > 0);
});

test("ActionScroll applies both layouts inside a ScrollView", () => {
  const src = readFileSync("apps/mobile/src/ui/ActionScroll.tsx", "utf8");
  assert.match(src, /<ScrollView[^>]*contentContainerStyle=\{actionContent\(bottom\)\}/);
  assert.match(src, /<View style=\{actionFooter\}>\{children\}<\/View>/);
});

test("screens with their own layout keep their primary action in the footer", () => {
  assert.match(footerOf(screen("TutorialScreen")), /<PrimaryButton label=\{step\.action\}/);
  assert.match(footerOf(screen("ProofCaptureScreen")), /<PrimaryButton label=\{t\('route\.ProofCapture\.primary'\)\}/);
  assert.match(footerOf(screen("ResultScreen")), /<PrimaryButton label=\{screen\.primary\.label\}/);
  assert.match(footerOf(screen("StatusScreen")), /<Button label=\{view\.trialAction\.label\}/);
  assert.match(footerOf(screen("RankTrialScreen")), /<Button label=\{view\.action\.label\}/);
});

test("StubScreen puts the primary action below the voice bar, nearest the thumb", () => {
  const footer = footerOf(screen("StubScreen"));
  assert.ok(footer.indexOf("<PrimaryButton") > footer.indexOf("<VoiceBar"));
  assert.notEqual(footer.indexOf("<VoiceBar"), -1);
});

test("RankTrialScreen opens its window at the top and pins only the primary action to the footer", () => {
  const src = screen("RankTrialScreen");
  const footer = footerOf(src);
  assert.doesNotMatch(footer, /<SystemWindow\b/, "a window inside the footer sinks to the bottom and leaves the top of the screen empty");
  assert.ok(src.indexOf("</SystemWindow>") < src.indexOf("<ActionFooter>"), "the window comes before the footer");
  assert.equal(footer.trim().split("\n").filter((l) => l.trim().startsWith("<")).length, 1, "the footer holds the primary action only");
});
