import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, root), "utf8"));
const require = createRequire(new URL("apps/mobile/package.json", root));

test("root declares the apps, packages and services workspaces", () => {
  const { workspaces } = readJson("package.json");
  for (const glob of ["apps/*", "packages/*", "services/*"]) {
    assert.ok(workspaces.includes(glob), `missing workspace glob ${glob}`);
  }
});

test("root typecheck fans out to workspaces", () => {
  const { scripts } = readJson("package.json");
  assert.match(scripts.typecheck, /npm run typecheck --workspaces --if-present/);
});

test("base tsconfig is strict and leaves module resolution to each workspace", () => {
  const { compilerOptions } = readJson("tsconfig.base.json");
  assert.equal(compilerOptions.strict, true);
  assert.equal(compilerOptions.noImplicitOverride, true);
  assert.equal(compilerOptions.verbatimModuleSyntax, true);
  for (const key of ["module", "moduleResolution", "target"]) {
    assert.equal(key in compilerOptions, false, `base must not set ${key}`);
  }
});

test("mobile resolves to Expo's bundler settings plus the strict base", () => {
  const ts = require("typescript");
  const file = fileURLToPath(new URL("apps/mobile/tsconfig.json", root));
  const read = ts.readConfigFile(file, ts.sys.readFile);
  assert.equal(read.error, undefined);
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, fileURLToPath(new URL("apps/mobile/", root)));
  const o = parsed.options;
  assert.equal(o.strict, true);
  assert.equal(o.noImplicitOverride, true);
  assert.equal(o.module, ts.ModuleKind.Preserve);
  assert.equal(o.moduleResolution, ts.ModuleResolutionKind.Bundler);
});
