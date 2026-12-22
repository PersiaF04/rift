import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("PR template includes the contracts consumer-ok checklist", () => {
  const tpl = readFileSync(".github/PULL_REQUEST_TEMPLATE.md", "utf8");
  assert.match(tpl, /docs\/prd\/protocols\.md/);
  assert.match(tpl, /additive = minor, breaking = major/);
  assert.match(tpl, /\[ \] Consumer review: `ok for apps`/);
  assert.match(tpl, /\[ \] Consumer review: `ok for workers`/);
  assert.match(tpl, /old version served until both consumers have moved/);
});

test("CI runs contract compatibility check and contract tests with full history", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  assert.match(ci, /fetch-depth:\s*0/);
  assert.match(ci, /CONTRACTS_BASE_REF:.*pull_request\.base\.sha.*github\.event\.before/);
  assert.match(ci, /npm run check:contracts/);
  assert.match(ci, /npm run test:contracts/);
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.scripts["check:contracts"], "node scripts/ci/contracts-check.mjs");
  assert.ok(pkg.scripts["test:contracts"]);
});
