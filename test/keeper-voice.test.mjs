import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync("docs/keeper-voice.md", "utf8");

function section(heading) {
  const start = doc.indexOf(`## ${heading}\n`);
  assert.notEqual(start, -1, `missing section: ${heading}`);
  const rest = doc.slice(start + heading.length + 4);
  const next = rest.indexOf("\n## ");
  return next === -1 ? rest : rest.slice(0, next);
}

function parseApprovedLines() {
  return section("50 Approved Lines")
    .split("\n")
    .filter((line) => /^\|\s*\d+\s*\|/.test(line))
    .map((line) => {
      const [, num, moment, text] = line.split("|").map((cell) => cell.trim());
      return { num: Number(num), moment, text };
    });
}

function parseAvoidTerms() {
  const rows = section("Words to Avoid")
    .split("\n")
    .filter((line) => line.startsWith("|") && !line.startsWith("| Category") && !line.startsWith("| ---"));
  return rows.flatMap((row) => {
    const avoidCol = row.split("|")[2] ?? "";
    return [...avoidCol.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  });
}

test("the guide documents E7 voice rules, tones, quiet hours and guardrails", () => {
  const rules = section("Voice Rules");
  for (const term of ["Blunt and short", "Second person", "Original world", "`strict`", "`encouraging`", "Quiet hours", "health, money or relationship"]) {
    assert.ok(rules.includes(term), `Voice Rules missing: ${term}`);
  }
});

test("the guide lists 50 unique approved lines covering every game moment", () => {
  const lines = parseApprovedLines();
  assert.equal(lines.length, 50, `expected 50 lines, got ${lines.length}`);
  assert.deepEqual(lines.map((l) => l.num), Array.from({ length: 50 }, (_, i) => i + 1));
  assert.equal(new Set(lines.map((l) => l.moment)).size, 50, "moments must be unique");
  assert.equal(new Set(lines.map((l) => l.text)).size, 50, "lines must be unique");

  const areas = new Set(lines.map((l) => l.moment.split(":")[0]));
  for (const area of ["Onboarding", "Lens", "Proof", "Progression", "Quests", "Household", "Ledger", "Echoes", "Social", "System"]) {
    assert.ok(areas.has(area), `missing moment area: ${area}`);
  }
});

test("every approved line obeys length, punctuation, voice and words-to-avoid rules", () => {
  const avoid = parseAvoidTerms().filter((t) => t !== "!");
  assert.ok(avoid.length >= 25, `expected at least 25 avoided terms, got ${avoid.length}`);

  for (const { num, text } of parseApprovedLines()) {
    const words = text.split(/\s+/).filter(Boolean);
    assert.ok(words.length >= 4 && words.length <= 15, `line ${num} has ${words.length} words: ${text}`);
    assert.ok(!text.includes("!"), `line ${num} uses an exclamation mark: ${text}`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(text), `line ${num} uses an emoji: ${text}`);
    assert.ok(!/\b(I|I'm|I've|my|we|our)\b/.test(text), `line ${num} uses first-person voice: ${text}`);

    for (const term of avoid) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = new RegExp(`\\b${escaped}\\b`, "i");
      assert.ok(!pattern.test(text), `line ${num} uses avoided term "${term}": ${text}`);
    }
  }
});
