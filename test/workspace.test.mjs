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

test("root test runs root tests then every workspace's tests", () => {
  const { scripts } = readJson("package.json");
  assert.match(scripts.test, /^npm run test:root && npm test --workspaces --if-present$/);
  assert.match(scripts["test:root"], /^node --test /);
  assert.equal(scripts.lint, "eslint .");
});

test("CI runs install, typecheck, lint and test as separate steps", () => {
  const ci = readFileSync(new URL(".github/workflows/ci.yml", root), "utf8");
  const runs = [...ci.matchAll(/^\s+- run: (.+)$/gm)].map((m) => m[1].trim());
  assert.deepEqual(runs, [
    "npm ci",
    "npm install --no-audit --no-fund", // required by the workflow safety check
    "npm run typecheck",
    "npm run lint",
    "npm test",
  ]);
});

const lint = async (code, filePath = "x.mjs") => {
  const { ESLint } = await import("eslint");
  const eslint = new ESLint({ cwd: fileURLToPath(root) });
  const [res] = await eslint.lintText(code, { filePath });
  return res.messages.map((m) => m.ruleId);
};

test("lint limits are 10 complexity and 400 lines, counting every line", async () => {
  const { ESLint } = await import("eslint");
  const cfg = await new ESLint({ cwd: fileURLToPath(root) }).calculateConfigForFile("x.mjs");
  assert.deepEqual(cfg.rules.complexity, [2, 10]);
  assert.deepEqual(cfg.rules["max-lines"], [2, { max: 400 }]);
});

test("lint flags complexity 11, a 401-line file and explicit any; clean code passes", async () => {
  const branches = Array.from({ length: 10 }, (_, i) => `if (a === ${i}) return ${i};`).join("\n");
  assert.deepEqual(await lint(`export function f(a) {\n${branches}\nreturn -1;\n}\n`), ["complexity"]);
  assert.deepEqual(await lint("\n// c\n".repeat(200) + "\n"), ["max-lines"]);
  assert.deepEqual(await lint("export const x: any = 1;\n", "x.ts"), ["@typescript-eslint/no-explicit-any"]);
  assert.deepEqual(await lint("export const x = 1;\n"), []);
});
