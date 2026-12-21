import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { runAxe } from "./axe-helper.mjs";

const app = "apps/web";
const json = (path) => JSON.parse(readFileSync(`${app}/${path}`, "utf8"));

test("the web app is a Next.js TypeScript workspace with a typecheck script", () => {
  const pkg = json("package.json");
  assert.equal(pkg.name, "@rift/web");
  assert.equal(pkg.type, "module");
  assert.equal(pkg.scripts.typecheck, "tsc --noEmit");
  for (const dep of ["next", "react", "react-dom"]) {
    assert.ok(pkg.dependencies[dep], `${dep} is missing`);
  }
});

test("apps/web typechecks", { timeout: 120_000 }, () => {
  execFileSync("npm", ["run", "typecheck", "--workspace", "@rift/web"], { stdio: "pipe" });
});

test("axe-core runs cleanly on a semantic main landmark", async () => {
  const violations = await runAxe(`<main><h1>RIFT</h1><a href="/account">Open account</a></main>`);
  assert.deepEqual(violations, []);
});
