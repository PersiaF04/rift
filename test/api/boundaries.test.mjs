import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";

const SRC = new URL("../../services/api/src/", import.meta.url);
const MODULES = ["quests-rota", "proof", "progression", "households", "learning", "social"];

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(new URL(`${e.name}/`, dir)) : [new URL(e.name, dir)]);

test("all six modules exist with an index.ts", () => {
  for (const m of MODULES) assert.ok(existsSync(new URL(`modules/${m}/index.ts`, SRC)), m);
});

test("modules are reached only through their index.ts", () => {
  for (const f of files(SRC).filter((u) => u.pathname.endsWith(".ts"))) {
    const own = /\/modules\/([^/]+)\//.exec(f.pathname)?.[1];
    for (const [, spec] of readFileSync(f, "utf8").matchAll(/from "([^"]+)"/g)) {
      const m = /modules\/([^/]+)(\/.*)?$/.exec(spec);
      if (!m || m[1] === own) continue;
      assert.equal(m[2], "/index.ts", `${f.pathname} deep-imports ${spec}`);
    }
  }
});

test("modules do not import each other", () => {
  for (const m of MODULES) {
    const src = readFileSync(new URL(`modules/${m}/index.ts`, SRC), "utf8");
    assert.doesNotMatch(src, /modules\//, m);
  }
});
