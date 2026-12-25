import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { describeCheck, spotCheckGroups } from "../../apps/mobile/src/house/spotCheck.ts";

const checks = [
  { proofId: "a", chore: "Floors", by: "Sam" },
  { proofId: "b", chore: "Dishes", by: "Ali", confirmedBy: "Jo" },
  { proofId: "c", chore: "Bins", by: "Jo" },
  { proofId: "d", chore: "Bath", by: "Sam", questionedBy: "Persia" },
];

test("spotCheckGroups splits waiting proofs from settled ones and keeps their order", () => {
  const { pending, resolved } = spotCheckGroups(checks);
  assert.deepEqual(pending.map((c) => c.proofId), ["a", "c"]);
  assert.deepEqual(resolved.map((c) => c.proofId), ["b", "d"]);
  assert.deepEqual(spotCheckGroups([]), { pending: [], resolved: [] });
});

test("describeCheck names who settled a proof, or says it waits on you", () => {
  assert.deepEqual(checks.map(describeCheck), ["Waiting for your check", "Confirmed by Jo", "Waiting for your check", "Questioned by Persia"]);
});

test("SpotCheckScreen frames proofs in SystemPanel and pairs Confirm with Question on each pending proof", () => {
  const screen = readFileSync("apps/mobile/src/screens/SpotCheckScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.match(screen, /<SystemPanel\b[^>]*kicker=\{t\('spotCheck\.kicker'\)\}/);
  assert.match(screen, /<SystemPanel\b[^>]*title=\{t\('spotCheck\.resolved'\)\}/);
  const item = screen.slice(screen.indexOf("pending.map("), screen.indexOf("</SystemPanel>"));
  assert.match(item, /<PrimaryButton label=\{`Confirm \$\{item\.chore\}`\}/, "confirm sits inside the pending proof it acts on");
  assert.match(item, /label=\{`Question \$\{item\.chore\}`\}/);
  assert.doesNotMatch(screen, /S16 \/\//, "no internal screen codes in the kicker");
  assert.match(en, /'spotCheck\.kicker':\s*'HOUSEHOLD \/\/ SPOT-CHECK'/);
});
