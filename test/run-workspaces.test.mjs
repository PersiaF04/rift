import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { listWorkspaces } from "../scripts/run-workspaces.mjs";

const runner = join(import.meta.dirname, "..", "scripts", "run-workspaces.mjs");

function fixture(workspaces, globs = ["apps/*"]) {
  const root = mkdtempSync(join(tmpdir(), "rw-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "fx", private: true, workspaces: globs }));
  for (const [name, scripts] of Object.entries(workspaces)) {
    mkdirSync(join(root, "apps", name), { recursive: true });
    writeFileSync(join(root, "apps", name, "package.json"), JSON.stringify({ name, version: "1.0.0", scripts }));
  }
  return root;
}
const run = (root, script) => spawnSync(process.execPath, [runner, script, "--root", root], { encoding: "utf8" });
// Each side writes its marker then waits up to 5s for the other's: passes only if they overlap.
const handshake = (me, other) =>
  `node -e "const f=require('fs');f.writeFileSync('../${me}.m','1');const t=Date.now();while(!f.existsSync('../${other}.m')){if(Date.now()-t>5000)process.exit(1)}"`;

for (const script of ["test", "build"]) {
  test(`${script}: workspaces run concurrently`, () => {
    const root = fixture({ a: { [script]: handshake("a", "b") }, b: { [script]: handshake("b", "a") } });
    assert.equal(run(root, script).status, 0);
  });

  test(`${script}: failure is named and others still finish`, () => {
    const root = fixture({ bad: { [script]: "node -e \"process.exit(1)\"" }, ok: { [script]: "node -e \"console.log('done')\"" } });
    const r = run(root, script);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /failed in: bad/);
    assert.match(r.stdout, /\[ok\] done/);
  });
}

test("workspace without the script is skipped", () => {
  const root = fixture({ a: {}, b: { test: "node -e \"\"" } });
  assert.equal(run(root, "test").status, 0);
});

test("unsupported glob errors; apps/* expands", () => {
  const root = fixture({ a: {} });
  assert.deepEqual(listWorkspaces(root).map((w) => w.name), ["a"]);
  writeFileSync(join(root, "package.json"), JSON.stringify({ workspaces: ["apps/**"] }));
  assert.notEqual(run(root, "test").status, 0);
});
