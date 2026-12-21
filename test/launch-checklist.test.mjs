import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync("docs/launch.md", "utf8");

function sectionBody(heading) {
  const sections = doc.split(/^## /m).slice(1);
  const found = sections.find((s) => s.startsWith(`${heading}\n`));
  assert.ok(found, `missing section: ## ${heading}`);
  return found.slice(heading.length + 1);
}

function checklistItems(text) {
  return [...text.matchAll(/^- \[( |x)\] (.+)$/gm)].map((m) => ({
    checked: m[1] === "x",
    text: m[2],
  }));
}

test("launch checklist covers all five E20.R3 sections with checklist items", () => {
  for (const heading of [
    "Legal",
    "Support inbox",
    "Status page",
    "Crash-free target",
    "Rollback plan",
  ]) {
    const items = checklistItems(sectionBody(heading));
    assert.ok(items.length >= 2, `${heading} must have at least two checklist items`);
    for (const item of items) {
      if (!item.checked) {
        assert.match(item.text, /Blocked:/, `unticked item must name what blocks it: ${item.text}`);
      }
    }
  }
});

test("launch checklist encodes PRD targets and architecture safeguards", () => {
  assert.match(sectionBody("Legal"), /decline by default/i);
  assert.match(sectionBody("Legal"), /docs\/data-inventory\.md/);
  assert.match(sectionBody("Legal"), /30-day hard delete/i);
  assert.match(sectionBody("Legal"), /Under-13/i);
  assert.match(sectionBody("Support inbox"), /24 h/);
  assert.match(sectionBody("Status page"), /\/healthz.*\/readyz/);
  assert.match(sectionBody("Crash-free target"), /99\.5%/);
  assert.match(sectionBody("Crash-free target"), /cohort of 50/i);
  assert.match(sectionBody("Rollback plan"), /expand-and-contract/i);
  assert.match(sectionBody("Rollback plan"), /pending verification/i);
});

test("status line stays not ready while any checklist item is unticked", () => {
  const hasUnticked = checklistItems(doc).some((item) => !item.checked);
  const statusLine = doc.match(/^Status:\s*(.+)$/m)?.[1] ?? "";
  assert.ok(statusLine.length > 0, "missing Status line");
  if (hasUnticked) {
    assert.match(statusLine, /not ready/i);
  }
});
