import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync("docs/design/critique/README.md", "utf8");

const DIMENSIONS = [
  "idea",
  "hierarchy",
  "typography",
  "spacing-and-alignment",
  "colour-roles",
  "imagery",
  "density",
  "distinctiveness",
  "concept-fit",
  "reference-fit",
  "mobile",
];

function parseScores(markdown) {
  const scores = new Map();
  for (const match of markdown.matchAll(/^\|\s*`([a-z-]+)`\s*\|\s*([0-4])\s*\|(.+)\|$/gm)) {
    scores.set(match[1], { score: Number(match[2]), rest: match[3] });
  }
  return scores;
}

test("critique report covers M0 baseline and M1, M2 and M3 milestone passes", () => {
  for (const pass of ["M0 baseline", "M1", "M2", "M3"]) {
    assert.match(doc, new RegExp(`^\\|\\s*${pass}\\s*\\|`, "m"), `missing milestone row: ${pass}`);
  }
  assert.match(doc, /375×667/);
  assert.match(doc, /430×932/);
});

test("critique report includes all web-design rubric fields and all 11 dimensions scored 0-4", () => {
  for (const field of ["CONCEPT:", "DISTINCTIVE MOVE:", "FOCAL:", "COUNTS:", "Generic tells seen:"]) {
    assert.ok(doc.includes(field), `missing rubric field: ${field}`);
  }
  const scores = parseScores(doc);
  for (const dim of DIMENSIONS) {
    assert.ok(scores.has(dim), `missing scored dimension: ${dim}`);
    const entry = scores.get(dim);
    if (entry.score < 3) {
      assert.match(entry.rest, /#\d+/, `score < 3 for ${dim} must reference a tracked issue`);
    }
  }
});

test("status stays not passed when idea is 0 or any dimension is below 3", () => {
  const scores = parseScores(doc);
  const blocked = [...scores.values()].some((s) => s.score < 3) || scores.get("idea")?.score === 0;
  const statusLine = doc.match(/^Status:\s*(.+)$/m)?.[1] ?? "";
  assert.ok(statusLine.length > 0, "missing Status line");
  if (blocked) {
    assert.match(statusLine, /not passed/i);
  }
});

test("findings table links filed GitHub issues for Devin", () => {
  const findingsSection = doc.split(/^## Findings filed for Devin$/m)[1] ?? "";
  const issues = [...findingsSection.matchAll(/\[#(\d+)\]\(https:\/\/github\.com\/PersiaF04\/rift\/issues\/\1\)/g)];
  assert.ok(issues.length >= 1, "must link at least one filed GitHub issue");
});
