import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const app = "apps/mobile";
const json = (path) => JSON.parse(readFileSync(`${app}/${path}`, "utf8"));

test("the mobile app is an Expo TypeScript workspace with a typecheck script", () => {
  const pkg = json("package.json");
  assert.equal(pkg.name, "@rift/mobile");
  assert.equal(pkg.type, "module");
  assert.equal(pkg.scripts.typecheck, "tsc --noEmit");
  for (const dep of ["expo", "react", "react-native", "react-native-web"]) {
    assert.ok(pkg.dependencies[dep], `${dep} is missing`);
  }
});

test("the Expo config names the app and builds web with Metro", () => {
  const { expo } = json("app.json");
  assert.equal(expo.name, "RIFT");
  assert.equal(expo.scheme, "rift");
  assert.equal(expo.web.bundler, "metro");
});

test("apps/mobile typechecks", { timeout: 120_000 }, () => {
  execFileSync("npm", ["run", "typecheck", "--workspace", "@rift/mobile"], { stdio: "pipe" });
});
