import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const decisions = readFileSync("docs/decisions.md", "utf8");

test("decisions.md entries are ordered newest first", () => {
  const dates = [...decisions.matchAll(/^## (\d{4}-\d{2}-\d{2}):/gm)].map((m) => m[1]);
  assert.ok(dates.length >= 2, "expected at least two dated decision entries");
  for (let i = 1; i < dates.length; i++) {
    assert.ok(
      dates[i - 1] >= dates[i],
      `expected newest-first order: ${dates[i - 1]} before ${dates[i]}`,
    );
  }
});

test("linked services v1 decision covers providers, scopes, freshness and revocation", () => {
  const sections = decisions.split(/\n(?=## )/);
  const section = sections.find((s) => /^## \d{4}-\d{2}-\d{2}: Linked services supported in v1/.test(s));
  assert.ok(section, "missing linked services v1 decision entry");

  for (const [label, pattern] of [
    ["coding provider (GitHub)", /GitHub App.*OAuth 2\.0/i],
    ["least-privilege OAuth scopes", /read:user.*never classic `repo`/i],
    ["no-scraping stance on LeetCode", /LeetCode.*no official public OAuth API/i],
    ["reading metadata and Recall proof", /Open Library.*Recall check/i],
    ["no live Goodreads API", /Goodreads closed new API keys/i],
    ["freshness and deduplication", /ETag.*unique `\(provider, external_event_id\)`/i],
    ["outage fallback to pending", /pending verification/i],
    ["in-app and external revocation", /disconnected.*revoked/s],
    ["replay provider mode", /RIFT_PROVIDERS=replay/],
  ]) {
    assert.match(section, pattern, `linked services decision missing ${label}`);
  }
});
