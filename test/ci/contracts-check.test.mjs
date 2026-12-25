import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { parseSemver, classifyBump, checkContracts, runContractsCheck } from "../../scripts/ci/contracts-check.mjs";

const BASE = `export const RankSchema = z.enum(["E", "D"]);\nexport const PlayerSchema = z.strictObject({ id: z.string(), xp: z.number() });`;

test("semver parsing and bump classification", () => {
  assert.deepEqual(parseSemver("1.2.3"), { major: 1, minor: 2, patch: 3 });
  assert.equal(parseSemver("1.2"), null);
  assert.equal(classifyBump(parseSemver("0.1.0"), parseSemver("1.0.0")), "major");
  assert.equal(classifyBump(parseSemver("1.0.0"), parseSemver("1.1.0")), "minor");
  assert.equal(classifyBump(parseSemver("1.1.0"), parseSemver("1.1.1")), "patch");
  assert.equal(classifyBump(parseSemver("1.1.0"), parseSemver("1.0.9")), "downgrade");
});

test("breaking changes without a major bump fail; major bump passes", () => {
  const cases = [
    ["removed export", `export const RankSchema = z.enum(["E", "D"]);`],
    ["removed field", `export const RankSchema = z.enum(["E", "D"]); export const PlayerSchema = z.strictObject({ id: z.string() });`],
    ["added required field", `export const RankSchema = z.enum(["E", "D"]); export const PlayerSchema = z.strictObject({ id: z.string(), xp: z.number(), tag: z.string() });`],
    ["required parent with optional child", `export const RankSchema = z.enum(["E", "D"]); export const PlayerSchema = z.strictObject({ id: z.string(), xp: z.number(), meta: z.strictObject({ note: z.string().optional() }) });`],
    ["changed field type", `export const RankSchema = z.enum(["E", "D"]); export const PlayerSchema = z.strictObject({ id: z.string(), xp: z.string() });`],
    ["removed enum value", `export const RankSchema = z.enum(["E"]); export const PlayerSchema = z.strictObject({ id: z.string(), xp: z.number() });`],
    ["removed named re-export", `export const RankSchema = z.enum(["E", "D"]); export const PlayerSchema = z.strictObject({ id: z.string(), xp: z.number() }); export { RankSchema } from "./r.ts";`, `${BASE}\nexport { RankSchema, PlayerSchema } from "./r.ts";`],
  ];
  for (const [label, headSrc, baseSrc = BASE] of cases) {
    const fail = checkContracts({ baseVersion: "0.1.0", headVersion: "0.2.0", baseFiles: { "p.ts": baseSrc }, headFiles: { "p.ts": headSrc } });
    assert.equal(fail.ok, false, `${label} must fail on minor bump`);
    assert.equal(fail.requiredBump, "major");
    const pass = checkContracts({ baseVersion: "0.1.0", headVersion: "1.0.0", baseFiles: { "p.ts": baseSrc }, headFiles: { "p.ts": headSrc } });
    assert.equal(pass.ok, true, `${label} must pass on major bump`);
  }
});

test("additive changes require at least a minor bump", () => {
  const headSrc = `export const RankSchema = z.enum(["E", "D", "C"]); export const PlayerSchema = z.strictObject({ id: z.string(), xp: z.number(), bio: z.string().optional() }); export const QuestSchema = z.strictObject({ id: z.string() });`;
  const noBump = checkContracts({ baseVersion: "1.0.0", headVersion: "1.0.0", baseFiles: { "p.ts": BASE }, headFiles: { "p.ts": headSrc } });
  assert.equal(noBump.ok, false);
  assert.equal(noBump.requiredBump, "minor");
  assert.equal(checkContracts({ baseVersion: "1.0.0", headVersion: "1.1.0", baseFiles: { "p.ts": BASE }, headFiles: { "p.ts": headSrc } }).ok, true);
  assert.equal(checkContracts({ baseVersion: "1.0.0", headVersion: "1.1.0", baseFiles: { "i.ts": `export { A } from "./a.ts"` }, headFiles: { "i.ts": `export { A } from "./a.ts"\nexport { B } from "./b.ts"` } }).ok, true);
});

test("protocol rules: no-contracts, initial scaffold, invalid version, and lane isolation", () => {
  assert.equal(checkContracts({ baseVersion: null, headVersion: null }).ok, true);
  assert.equal(checkContracts({ baseVersion: null, headVersion: "0.1.0" }).ok, true);
  assert.equal(checkContracts({ baseExists: true, headExists: true, baseVersion: "0.1.0", headVersion: "bad" }).ok, false);
  const mixed = checkContracts({ baseVersion: "1.0.0", headVersion: "1.0.0", changedFiles: ["packages/contracts/src/a.ts", "apps/mobile/src/x.ts"] });
  assert.equal(mixed.ok, false);
  assert.match(mixed.reasons[0], /must not mix other lanes/);
});

test("runContractsCheck detects breaking change in a real git repo", () => {
  const dir = mkdtempSync(join(tmpdir(), "rift-contracts-"));
  const git = (args) => execFileSync("git", args, { cwd: dir, env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
  try {
    git(["init", "-b", "main"]);
    mkdirSync(join(dir, "packages/contracts/src"), { recursive: true });
    writeFileSync(join(dir, "packages/contracts/package.json"), JSON.stringify({ name: "@rift/contracts", version: "1.0.0" }));
    writeFileSync(join(dir, "packages/contracts/src/a.ts"), `export const A = z.strictObject({ id: z.string() });\n`);
    git(["add", "."]); git(["commit", "-m", "base"]);
    writeFileSync(join(dir, "packages/contracts/src/a.ts"), `export const A = z.strictObject({ id: z.number() });\n`);
    git(["add", "."]); git(["commit", "-m", "break"]);
    assert.equal(runContractsCheck({ baseRef: "HEAD~1", cwd: dir }).ok, false);
    assert.equal(runContractsCheck({ baseRef: "refs/heads/missing", cwd: dir }).ok, false);
    writeFileSync(join(dir, "packages/contracts/package.json"), JSON.stringify({ name: "@rift/contracts", version: "2.0.0" }));
    git(["add", "."]); git(["commit", "-m", "major"]);
    assert.equal(runContractsCheck({ baseRef: "HEAD~2", cwd: dir }).ok, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("parser ignores brackets, commas and escaped quotes inside strings and splits bare newline statements", () => {
  const check = (head) => checkContracts({ baseVersion: "0.1.0", headVersion: "0.1.0", baseFiles: { "a.ts": BASE }, headFiles: { "a.ts": head } });
  const quoted = `export const RankSchema = z.enum(["E", "D"]);\nexport const PlayerSchema = z.strictObject({ id: z.string().describe("a, (b] \\\\" }"), xp: z.number() });`;
  assert.deepEqual(check(quoted).reasons, ["breaking change requires a major version bump (0.1.0 -> 0.1.0): changed a.ts:PlayerSchema"]);
  const newlines = `export const RankSchema = z.enum(["E", "D"])\nexport const PlayerSchema = z.strictObject({ id: z.string(), xp: z.number() })`;
  assert.deepEqual(check(newlines), { ok: true, requiredBump: "none", actualBump: "none", reasons: [] });
  const nestedOptional = `export const RankSchema = z.enum(["E", "D"]);\nexport const PlayerSchema = z.strictObject({ id: z.string(), xp: z.number(), tag: z.string().optional(), meta: z.object({ a: z.string().optional() }) });`;
  assert.deepEqual(check(nestedOptional).requiredBump, "major");
  const optionalOnly = `export const RankSchema = z.enum(["E", "D"]);\nexport const PlayerSchema = z.strictObject({ id: z.string(), xp: z.number(), tag: z.string().optional() });`;
  assert.deepEqual(check(optionalOnly).requiredBump, "minor");
});
