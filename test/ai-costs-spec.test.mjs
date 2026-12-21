import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync("docs/prd/ai-costs.md", "utf8");
const readme = readFileSync("docs/prd/README.md", "utf8");

function sectionBody(heading) {
  const sections = doc.split(/^## /m).slice(1);
  const found = sections.find((s) => s.startsWith(`${heading}\n`));
  assert.ok(found, `missing section: ## ${heading}`);
  return found.slice(heading.length + 1);
}

test("ai-costs spec is indexed in docs/prd/README.md and covers every required section", () => {
  assert.match(readme, /\[ai-costs\.md\]\(ai-costs\.md\)/);
  for (const heading of [
    "Currency and windows",
    "What counts",
    "Caps and shedding priority",
    "Atomic reservation and reconciliation",
    "Circuit breaker and retry policy",
    "Per-journey timeouts, retries and fallbacks",
    "Handoff to #9",
  ]) {
    assert.ok(sectionBody(heading).trim().length > 0, `empty section: ${heading}`);
  }
});

test("ai-costs spec encodes currency, atomic reservation, shedding and breaker invariants", () => {
  assert.match(sectionBody("Currency and windows"), /USD microdollars/);
  assert.match(sectionBody("Currency and windows"), /429 Too Many Requests/);
  assert.match(sectionBody("Currency and windows"), /Retry-After/);
  assert.match(sectionBody("What counts"), /Zero-retention/i);
  assert.match(sectionBody("Caps and shedding priority"), /sheddable/);
  assert.match(sectionBody("Atomic reservation and reconciliation"), /SELECT \.\.\. FOR UPDATE/);
  assert.match(sectionBody("Atomic reservation and reconciliation"), /idempotency_key/);
  assert.match(sectionBody("Atomic reservation and reconciliation"), /never run inside a database transaction/i);
  assert.match(sectionBody("Circuit breaker and retry policy"), /half-open/);
  assert.match(sectionBody("Circuit breaker and retry policy"), /jitter/i);
  assert.match(sectionBody("Handoff to #9"), /#9/);
});

test("per-journey table covers all six AI journeys and never rejects proofs at cap or outage", () => {
  const table = sectionBody("Per-journey timeouts, retries and fallbacks");
  for (const journey of [
    "Open Rift",
    "Proof judging",
    "Appeal council",
    "Rank Trial judging",
    "Live Keeper",
    "Weekly Ledger",
  ]) {
    assert.match(table, new RegExp(journey), `missing journey: ${journey}`);
  }
  assert.match(table, /Housemate confirmation \(never reject\)/);
  assert.match(table, /pending verification.*never reject/);
});
