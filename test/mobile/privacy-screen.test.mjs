import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { canPressDelete, dataSummaryRows, typedPhrase } from "../../apps/mobile/src/privacy/data.ts";

test("dataSummaryRows splits what RIFT holds into label and value, with the privacy notes kept", () => {
  const rows = dataSummaryRows({ profile: "@persia, Rank E", redactedProofCount: 3, householdName: "Flat 4", auditRowCount: 12 });
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [
    ["Profile", "@persia, Rank E"], ["Proofs", "3 redacted"], ["Household", "Flat 4"], ["Redaction audit", "12 rows"],
  ]);
  assert.equal(rows[1].note, "Unredacted frames never leave this phone.");
  assert.equal(rows[3].note, "Metadata only.");
  assert.equal(dataSummaryRows({ profile: "none", redactedProofCount: 0, auditRowCount: 0 })[2].value, "None");
});

test("PrivacyScreen frames the record, export and delete in SystemPanels with export as the one primary action", () => {
  const screen = readFileSync("apps/mobile/src/screens/PrivacyScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  const body = screen.slice(screen.indexOf("export function PrivacyScreen"), screen.indexOf("export function PrivacyRoute"));
  assert.equal(body.match(/<SystemPanel\b/g)?.length, 3);
  assert.match(body, /<SystemPanel kicker=\{t\('privacy\.kicker'\)\} title=\{t\('privacy\.heldTitle'\)\}>/);
  assert.match(body, /<SystemPanel kicker=\{t\('privacy\.exportKicker'\)\}/);
  assert.match(body, /<SystemPanel title=\{dv\.title \?\? t\('privacy\.deleteTitle'\)\} accent=\{del\.kind !== 'closed'\}>/);
  assert.equal(body.match(/<PrimaryButton\b/g)?.length, 1, "one primary action per screen");
  assert.match(body, /<PrimaryButton label=\{ev\.action\}/);
  assert.doesNotMatch(body, /S24 \/\//, "no internal screen codes in a kicker");
  assert.match(en, /'privacy\.kicker':\s*'KEEPER \/\/ RECORD'/);
});

test("canPressDelete opens the confirmation, then arms only once DELETE is typed, and never while deleting", () => {
  assert.equal(canPressDelete({ kind: "closed" }), true);
  assert.equal(canPressDelete({ kind: "confirming", typed: "DEL" }), false);
  assert.equal(canPressDelete({ kind: "confirming", typed: " DELETE " }), true);
  assert.equal(canPressDelete({ kind: "failed", typed: "DELETE", error: { kind: "offline" } }), true);
  assert.equal(canPressDelete({ kind: "deleting" }), false);
  assert.equal(typedPhrase({ kind: "deleting" }), null);
  assert.equal(typedPhrase({ kind: "failed", typed: "DE", error: { kind: "offline" } }), "DE");
});
