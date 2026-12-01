import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

test("the repo records its kind as a product", () => {
  const project = JSON.parse(readFileSync(".harness/project.json", "utf8"));
  assert.equal(project.kind, "product");
});

test("the architecture model and its generated views exist", () => {
  for (const path of [
    "docs/architecture/architecture.yaml",
    "docs/architecture/README.md",
    "docs/architecture/overview.svg",
    "docs/architecture/overview.excalidraw",
  ]) assert.ok(existsSync(path), `${path} is missing`);
});

test("the README keeps the At a glance overview", () => {
  const readme = readFileSync("README.md", "utf8");
  assert.match(readme, /## At a glance/);
  assert.match(readme, /docs\/architecture\/overview\.svg/);
});
