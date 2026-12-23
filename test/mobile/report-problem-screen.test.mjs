import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const screen = readFileSync("apps/mobile/src/screens/ReportProblemScreen.tsx", "utf8");
const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
const form = screen.slice(screen.indexOf("function ReportForm"), screen.indexOf("type ShotProps"));
const shotPanel = screen.slice(screen.indexOf("function ShotPanel"));

test("ReportProblem frames the description and the screenshot in their own SystemPanels", () => {
  assert.match(form, /<SystemPanel kicker=\{t\('report\.kicker'\)\} title=\{view\.title \?\? t\('report\.prompt'\)\} accent=\{sent\}>/);
  assert.match(shotPanel, /<SystemPanel kicker=\{t\('report\.shotKicker'\)\} title=\{t\('report\.shotTitle'\)\} accent=\{shot\.kind === 'failed'\}>/);
  assert.match(form, /\{sent \? null : <ShotPanel\b/, "the screenshot panel leaves once the report is sent");
  assert.match(en, /'report\.kicker': 'KEEPER \/\/ REPORT'/);
  assert.match(en, /'report\.shotTitle': 'Screenshot \(optional\)'/);
  assert.doesNotMatch(screen, /'S\d+ \/\//, "no internal screen codes in a kicker");
});

test("ReportProblem shows exactly one primary at a time: Send while drafting, Done once sent", () => {
  assert.equal(form.match(/<PrimaryButton\b/g)?.length, 2);
  assert.match(form, /\{sent \? <PrimaryButton label=\{doneLabel\} onPress=\{onDone\} \/> : null\}/);
  assert.match(form, /\{!sent && view\.action \? <PrimaryButton label=\{view\.action\} disabled=\{!canSend\(description, shot, report\) \|\| view\.busy\}/);
  assert.doesNotMatch(shotPanel, /<PrimaryButton\b/, "screenshot actions stay secondary");
  assert.match(form, /editable=\{!locked\}/, "the description locks while sending and after sending");
});
