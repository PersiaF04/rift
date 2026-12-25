import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { QUEST_KINDS, choiceGroups, choose, draftFor } from "../../apps/mobile/src/quests/editor.ts";
import { en } from "../../apps/mobile/src/i18n/en.ts";

test("choiceGroups lists type, effort, repeats and proof with the draft's picks", () => {
  const d = { ...draftFor("reading"), effort: 2, cadence: "weekly", proofKind: "recall" };
  assert.deepEqual(choiceGroups(d), [
    { field: "kind", options: ["chore", "coding", "reading"], value: "reading" },
    { field: "effort", options: ["1", "2", "3"], value: "2" },
    { field: "cadence", options: ["daily", "weekly"], value: "weekly" },
    { field: "proofKind", options: ["housemate", "recall"], value: "recall" },
  ]);
});

test("choose applies one pick, keeps proof valid on a kind change and ignores options a group lacks", () => {
  const d = { ...draftFor("reading"), title: "Read", proofKind: "recall" };
  assert.equal(choose(d, "effort", "3").effort, 3);
  assert.equal(choose(d, "cadence", "weekly").cadence, "weekly");
  assert.equal(choose(d, "proofKind", "housemate").proofKind, "housemate");
  assert.deepEqual(choose(d, "kind", "chore"), { ...d, kind: "chore", proofKind: "housemate" });
  assert.equal(choose(d, "proofKind", "camera"), d, "camera is never offered");
  assert.equal(choose(d, "effort", "4"), d);
  assert.equal(choose(d, "proofKind", "linked_service"), d, "linked service is only for coding");
});

test("every option of every group has an English label and a group name", () => {
  for (const kind of QUEST_KINDS) {
    for (const g of choiceGroups(draftFor(kind))) {
      assert.ok(en[`questEditor.field.${g.field}`], g.field);
      for (const o of g.options) assert.ok(en[`questEditor.${g.field}.${o}`], `${g.field}.${o}`);
    }
  }
});

test("QuestEditorScreen frames the form in one SystemPanel with radio groups and one primary", () => {
  const screen = readFileSync("apps/mobile/src/screens/QuestEditorScreen.tsx", "utf8");
  assert.match(screen, /<SystemPanel kicker=\{t\('questEditor\.kicker'\)\}>/, "kicker only: the header already names the screen");
  assert.match(screen, /<ChoiceGroup\b/);
  assert.doesNotMatch(screen, /\(on\)/, "selection is a radio state, not a label suffix");
  assert.equal(screen.match(/<PrimaryButton\b/g)?.length, 1);
  const group = readFileSync("apps/mobile/src/ui/ChoiceGroup.tsx", "utf8");
  assert.match(group, /accessibilityRole="radiogroup"/);
  assert.match(group, /accessibilityRole="radio"[^>]*accessibilityState=\{\{ checked: on \}\}/);
  assert.equal(en["questEditor.kicker"], "KEEPER // NEW QUEST");
});
