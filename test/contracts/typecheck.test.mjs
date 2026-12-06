import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const tsc = new URL("../../node_modules/.bin/tsc", import.meta.url).pathname;

test("packages/contracts typechecks (tsc --noEmit)", () => {
  assert.ok(existsSync(tsc), "tsc missing: run npm install");
  const r = spawnSync(tsc, ["--noEmit", "-p", "packages/contracts"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
