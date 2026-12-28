import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ci = readFileSync(".github/workflows/ci.yml", "utf8").replace(/\r\n/g, "\n");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));

// The `run:` commands of the `test` job, in order.
const runs = () => [...ci.matchAll(/^\s+run: (.+)$/gm)].map((m) => m[1].trim());

test("CI's test job runs on ubuntu-latest", () => {
  assert.match(ci, /^ {2}test:\n {4}runs-on: ubuntu-latest$/m);
});

test("CI runs typecheck, lint and tests, with lint before the slower test step", () => {
  const steps = runs();
  for (const cmd of ["npm run typecheck", "npm run lint", "npm test"]) assert.ok(steps.includes(cmd), `missing ${cmd}`);
  assert.ok(steps.indexOf("npm run lint") < steps.indexOf("npm test"));
});

test("the lint script lints the whole repo and fails on any error", () => {
  assert.equal(pkg.scripts.lint, "eslint .");
  assert.doesNotMatch(ci, /npm run lint.*(\|\||continue-on-error)/);
  assert.doesNotMatch(ci, /continue-on-error:\s*true/);
});
