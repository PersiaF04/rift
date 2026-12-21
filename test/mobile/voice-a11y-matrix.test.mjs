import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { routes } from "../../apps/mobile/src/navigation/routes.ts";

const doc = readFileSync("docs/design/a11y.md", "utf8");
const feedbackSrc = readFileSync("apps/mobile/src/system-window/feedback.ts", "utf8");

function section(heading) {
  const found = doc.split(/^## /m).slice(1).find((s) => s.startsWith(`${heading}\n`));
  assert.ok(found, `missing section: ## ${heading}`);
  return found.slice(heading.length + 1);
}

function parseTable(body) {
  const lines = body.split("\n").filter((l) => l.startsWith("|"));
  assert.ok(lines.length >= 3, "expected a markdown table with header, separator and rows");
  const cells = (line) => line.split("|").slice(1, -1).map((c) => c.trim());
  const headers = cells(lines[0]);
  return lines.slice(2).map((line) => {
    const vals = cells(line);
    assert.equal(vals.length, headers.length, `row column count mismatch: ${line}`);
    for (const v of vals) assert.ok(v.length > 0 && !/\bTBD\b/i.test(v), `empty or TBD cell in: ${line}`);
    return Object.fromEntries(headers.map((h, i) => [h, vals[i]]));
  });
}

test("supported voice actions cover core routes with non-voice equivalents and captions", () => {
  const rows = parseTable(section("Supported voice actions"));
  const routeNames = new Set(routes.map((r) => r.name));
  const covered = new Set();
  for (const row of rows) {
    const m = row["Route / Screen"].match(/`([A-Za-z]+)`/);
    if (m) {
      assert.ok(routeNames.has(m[1]), `unknown route in matrix: ${m[1]}`);
      covered.add(m[1]);
    }
    assert.match(row["Non-voice equivalent"], /Button|input/i, `missing touch control for ${row.Action}`);
    assert.ok(row["Caption / on-screen output"].length >= 10, `caption too brief for ${row.Action}`);
  }
  for (const required of ["Home", "Lens", "RiftWindow", "ActiveRift", "ProofCapture", "Result", "RankUp", "Household", "RotaWeek", "SpotCheck"]) {
    assert.ok(covered.has(required), `missing voice action for route ${required}`);
  }
  assert.ok(rows.some((r) => /Recall/i.test(r.Action) && /typed/i.test(r["Non-voice equivalent"])), "Recall must have a typed fallback");
  assert.ok(rows.some((r) => /Appeal/i.test(r.Action) && /confirm/i.test(r["Safety / confirmation"])), "Appeal must require confirmation");
});

test("mic and speech permission matrix covers every OS state without dead ends", () => {
  const body = section("Mic and speech permission states");
  assert.match(body, /NSMicrophoneUsageDescription/);
  assert.match(body, /NSSpeechRecognitionUsageDescription/);
  assert.match(body, /RECORD_AUDIO/);
  const rows = parseTable(body);
  const states = rows.map((r) => r.State.toLowerCase());
  for (const expected of ["undetermined", "granted", "denied", "restricted", "revoked"]) {
    assert.ok(states.some((s) => s.includes(expected)), `missing permission state: ${expected}`);
  }
  for (const row of rows) {
    assert.match(row["Non-voice fallback"], /touch|Button|typed/i, `no non-voice fallback for ${row.State}`);
  }
});

test("noisy-room and recognition failure matrix caps retries and preserves state", () => {
  const rows = parseTable(section("Failure handling (noisy room and recognition)"));
  const modes = rows.map((r) => r["Failure mode"].toLowerCase());
  for (const expected of ["noisy room", "no speech", "ambiguous", "offline", "interrupted"]) {
    assert.ok(modes.some((m) => m.includes(expected)), `missing failure mode: ${expected}`);
  }
  const noisy = rows.find((r) => /noisy room/i.test(r["Failure mode"]));
  assert.match(noisy["Retry / escalation"], /2|max/i, "noisy room must cap automatic retries");
  assert.match(noisy["State safety & non-voice fallback"], /tap|Button|typed/i, "noisy room must fall back to touch");
  const ambiguous = rows.find((r) => /ambiguous/i.test(r["Failure mode"]));
  assert.match(ambiguous["Retry / escalation"], /never auto-executes/i);
});

test("captions cover every semantic sound cue and enforce E16.R2 invariants", () => {
  const body = section("Captions and sound-with-meaning (E16.R2)");
  assert.match(body, /Dynamic Type/i);
  assert.match(body, /Colour is never the only signal/i);
  const rows = parseTable(body);
  for (const cue of feedbackSrc.matchAll(/'(window\.\w+)'/g)) {
    assert.match(body, new RegExp(cue[1].replace(".", "\\.")), `missing caption rule for ${cue[1]}`);
  }
  for (const row of rows) {
    assert.match(row["Mute & reduced-motion behaviour"], /mute/i, `missing mute rule for ${row["Audio / spoken source"]}`);
  }
});
